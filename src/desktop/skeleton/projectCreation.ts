import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { checkConfiguredProject } from '../../db/desktop/operationContract';
import { assertFreshCreationLanguages } from '../../db/desktop/projectLanguages';
import {
  configuredProjectDigest,
  type ConfiguredProjectInput,
} from '../../db/desktop/projectCreation';
import { CreationHistory } from './projectCreationHistory';
import { PROJECT_LOCK_NAME } from './projectLock';
import {
  CreationFiles,
  existsEntry,
  assertRegularFile,
  fileDeviceInode,
  syncPath,
  errorCode,
  type CreationAuthority,
  type CreationRecord,
  type CreationState,
} from './projectCreationFiles';
import { inspectCreationDatabase, prepareCreationDatabase } from './projectCreationDatabase';
export type { CreationAuthority, CreationState } from './projectCreationFiles';

interface CreationHooks {
  checkpoint?: (step: string) => void;
  link?: typeof fs.linkSync;
}
const DEFINITE = ['ENOTSUP', 'EOPNOTSUPP', 'EXDEV', 'EPERM', 'EACCES', 'EROFS', 'ENOSPC', 'EDQUOT'];
const UNSUPPORTED = ['ENOTSUP', 'EOPNOTSUPP', 'EXDEV'];
export class CreationTargetExistsError extends Error {
  constructor() {
    super('creation target already exists');
  }
}

/** Trusted host commands only. The caller must renew native directory authorization after restart. */
export class ProjectCreation {
  private readonly files: CreationFiles;
  private readonly history: CreationHistory;
  constructor(
    userDataRoot: string,
    private readonly hooks: CreationHooks = {},
  ) {
    this.files = new CreationFiles(userDataRoot);
    this.history = new CreationHistory(this.files);
  }
  private input(raw: unknown): ConfiguredProjectInput {
    const input = checkConfiguredProject(raw);
    // Format 53 cannot persist a confirmed code. Reject before reserving a directory.
    if (input.shortCode !== undefined) throw Error('numbered project creation is not enabled');
    this.files.locations(input);
    return input;
  }
  inspect(raw: unknown, authority: CreationAuthority): CreationState {
    try {
      const input = this.input(raw);
      return this.history.authorized(input, authority, () =>
        this.inspectUnlocked(input, authority),
      );
    } catch (error) {
      if (error instanceof Error && error.message === 'creation generation expired')
        return { state: 'expired' };
      return {
        state: 'unknown',
        reason:
          error instanceof Error && error.message === 'creation coordinator busy'
            ? 'creator-busy'
            : 'unverified',
      };
    }
  }
  private inspectUnlocked(
    input: ConfiguredProjectInput,
    authority: CreationAuthority,
  ): CreationState {
    const terminal = this.files.terminal(input);
    if (terminal) return { state: terminal };
    const record = this.files.read(input);
    if (record.parentIdentity !== authority.identity) return { state: 'unknown' };
    if (record.cancelled) return { state: 'cancelled' };
    const loc = this.files.locations(input);
    if (!existsEntry(loc.folder))
      return {
        state:
          record.directoryIdentity !== null || record.published || record.publicationAttempted
            ? 'unknown'
            : 'not-submitted',
      };
    try {
      if (
        !fs.lstatSync(loc.folder).isDirectory() ||
        fs.lstatSync(loc.folder).isSymbolicLink() ||
        record.directoryIdentity === null ||
        fileDeviceInode(loc.folder) !== record.directoryIdentity
      )
        return { state: 'unknown' };
      const marker = existsEntry(loc.marker);
      if (marker) {
        assertRegularFile(loc.marker);
        const saved = JSON.parse(fs.readFileSync(loc.marker, 'utf8')) as Record<string, unknown>;
        if (
          saved.operationId !== input.operationId ||
          saved.projectId !== input.projectId ||
          saved.digest !== record.digest
        )
          return { state: 'unknown' };
      } else if (!record.published || !existsEntry(loc.final)) return { state: 'unknown' };
      if (existsEntry(loc.final)) {
        const stat = assertRegularFile(loc.final);
        const probe = inspectCreationDatabase(loc.final, this.files.root, record);
        if (probe.state !== 'committed') return { state: 'unknown' };
        const alias = existsEntry(loc.stage);
        if (alias) {
          assertRegularFile(loc.stage);
          if (fileDeviceInode(loc.stage) !== fileDeviceInode(loc.final) || stat.nlink !== 2)
            return { state: 'unknown' };
        } else if (stat.nlink !== 1) return { state: 'unknown' };
        return {
          ...probe,
          needsCleanup: marker || alias || !record.published || record.terminalAt === undefined,
        };
      }
      if (record.publicationAttempted || record.published) return { state: 'unknown' };
      const allowed = new Set([
        path.basename(loc.marker),
        path.basename(loc.stage),
        `${path.basename(loc.stage)}-journal`,
        PROJECT_LOCK_NAME,
      ]);
      if (fs.readdirSync(loc.folder).some((name) => !allowed.has(name)))
        return { state: 'unknown' };
      if (!existsEntry(loc.stage)) return { state: 'incomplete' };
      if (assertRegularFile(loc.stage).nlink !== 1) return { state: 'unknown' };
      const probe = inspectCreationDatabase(loc.stage, this.files.root, record, 'stage');
      return probe.state === 'committed'
        ? {
            state: 'staged',
            ...(record.publicationFailure ? { failure: record.publicationFailure.code } : {}),
          }
        : { state: 'incomplete' };
    } catch {
      return { state: 'unknown' };
    }
  }
  create(raw: unknown, authority: CreationAuthority, resume = false): CreationState {
    const input = this.input(raw);
    return this.history.authorized(input, authority, () => {
      if (this.files.terminal(input)) throw new Error('creation operation is closed');
      const loc = this.files.locations(input);
      const fresh = !existsEntry(loc.intent);
      let record: CreationRecord;
      if (!fresh) record = this.files.read(input);
      else {
        if (resume) return { state: 'unknown' };
        assertFreshCreationLanguages(input);
        record = {
          schemaVersion: 1,
          input,
          digest: configuredProjectDigest(input),
          parentIdentity: authority.identity,
          directoryIdentity: null,
          publicationAttempted: false,
          published: false,
        };
        this.files.save(loc.intent, record, true);
      }
      if (record.parentIdentity !== authority.identity || record.cancelled)
        throw new Error('creation operation is closed or authorization changed');
      this.hooks.checkpoint?.('intent');
      if (record.directoryIdentity === null) {
        try {
          fs.mkdirSync(loc.folder, { mode: 0o700 });
        } catch (error) {
          // Only this first mkdir proves no target was created; a resumed intent may own unrecorded files.
          if (!fresh || errorCode(error) !== 'EEXIST') throw error;
          record.cancelled = true;
          record.terminalAt = Date.now();
          this.files.save(loc.intent, record);
          throw new CreationTargetExistsError();
        }
        syncPath(authority.parent);
        this.hooks.checkpoint?.('mkdir');
        this.files.save(
          loc.marker,
          { operationId: input.operationId, projectId: input.projectId, digest: record.digest },
          true,
        );
        this.hooks.checkpoint?.('marker');
        record.directoryIdentity = fileDeviceInode(loc.folder);
        this.files.save(loc.intent, record);
      }
      this.hooks.checkpoint?.('owner');
      const state = this.inspectUnlocked(input, authority);
      if (state.state === 'unknown' || state.state === 'cancelled' || state.state === 'abandoned')
        return state;
      return this.files.projectLocked(record, () => {
        const checked = this.inspectUnlocked(input, authority);
        if (checked.state === 'committed') return this.finish(record);
        if (checked.state !== 'staged' && checked.state !== 'incomplete') return checked;
        if (
          checked.state === 'staged' &&
          record.publicationFailure &&
          UNSUPPORTED.includes(record.publicationFailure.code)
        )
          return checked;
        if (checked.state === 'incomplete')
          prepareCreationDatabase(loc.stage, this.files.root, record, this.hooks.checkpoint);
        this.hooks.checkpoint?.('committed');
        const stageIdentity = fileDeviceInode(loc.stage);
        record.publicationAttempted = true;
        record.publicationAttemptId = randomUUID();
        delete record.publicationFailure;
        this.files.save(loc.intent, record);
        this.hooks.checkpoint?.('publishing');
        try {
          (this.hooks.link ?? fs.linkSync)(loc.stage, loc.final);
        } catch (error) {
          if (
            DEFINITE.includes(errorCode(error)) &&
            !existsEntry(loc.final) &&
            fileDeviceInode(loc.folder) === record.directoryIdentity &&
            assertRegularFile(loc.stage).nlink === 1 &&
            fileDeviceInode(loc.stage) === stageIdentity
          ) {
            record.publicationAttempted = false;
            record.publicationFailure = {
              code: errorCode(error),
              attemptId: record.publicationAttemptId,
              observedAt: Date.now(),
            };
            this.files.save(loc.intent, record);
            this.hooks.checkpoint?.('link-error-recorded');
            return { state: 'staged', failure: errorCode(error) };
          }
          throw error;
        }
        syncPath(loc.folder);
        this.hooks.checkpoint?.('linked');
        return this.finish(record);
      });
    });
  }
  private finish(record: CreationRecord): CreationState {
    const loc = this.files.locations(record.input);
    const probe = inspectCreationDatabase(loc.final, this.files.root, record);
    if (probe.state !== 'committed') throw new Error('creation publication is unverified');
    const final = assertRegularFile(loc.final);
    if (existsEntry(loc.stage)) {
      assertRegularFile(loc.stage);
      if (fileDeviceInode(loc.stage) !== fileDeviceInode(loc.final) || final.nlink !== 2)
        throw new Error('creation alias is unverified');
      fs.unlinkSync(loc.stage);
      syncPath(loc.folder);
    } else if (final.nlink !== 1) throw new Error('creation aliases are unverified');
    this.hooks.checkpoint?.('unlinked');
    record.published = true;
    this.files.save(loc.intent, record);
    this.hooks.checkpoint?.('host-recorded');
    if (existsEntry(loc.marker)) {
      fs.unlinkSync(loc.marker);
      syncPath(loc.folder);
    }
    record.terminalAt ??= Date.now();
    this.files.save(loc.intent, record);
    this.hooks.checkpoint?.('marker-removed');
    return { state: 'committed', result: probe.result, needsCleanup: false };
  }
  cancel(raw: unknown, authority: CreationAuthority): CreationState {
    const input = this.input(raw);
    return this.history.authorized(input, authority, () => {
      const state = this.inspectUnlocked(input, authority);
      if (state.state !== 'not-submitted' && state.state !== 'incomplete') return state;
      const record = this.files.read(input);
      const loc = this.files.locations(input);
      if (state.state === 'incomplete') {
        this.files.projectLocked(record, () => {
          for (const file of [loc.stage, `${loc.stage}-journal`])
            if (existsEntry(file)) {
              assertRegularFile(file);
              fs.unlinkSync(file);
            }
        });
        fs.unlinkSync(loc.marker);
        fs.rmdirSync(loc.folder);
        syncPath(authority.parent);
      }
      record.cancelled = true;
      record.terminalAt = Date.now();
      this.files.save(loc.intent, record);
      return { state: 'cancelled' };
    });
  }
  abandon(raw: unknown, authority: CreationAuthority): CreationState {
    const input = this.input(raw);
    return this.history.authorized(input, authority, () => {
      const terminal = this.files.terminal(input);
      if (terminal) return { state: terminal };
      const state = this.inspectUnlocked(input, authority);
      if (state.state === 'committed') return state;
      this.files.save(
        this.files.locations(input).terminal,
        {
          schemaVersion: 1,
          operationId: input.operationId,
          digest: configuredProjectDigest(input),
          state: 'abandoned',
          terminalAt: Date.now(),
        },
        true,
      );
      return { state: 'abandoned' };
    });
  }
}
