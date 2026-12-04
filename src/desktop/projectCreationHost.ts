import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { checkConfiguredProject } from '../db/desktop/operationContract';
import { configuredProjectDigest } from '../db/desktop/projectCreation';
import type { ConfiguredProjectInput } from '../db/desktop/projectCreation';
import { DESKTOP_PROJECT_USER_VERSION } from '../db/desktop/schema';
import {
  desktopSessionEpoch,
  liveDesktopSession,
  openPreparedDesktopSession,
} from '../db/desktop/projectSession';
import { projectBackupDir } from './skeleton/userDataLayout';
import type {
  CreationAction,
  CreationReply,
  CreationAuthority,
  ProjectCreationResult,
  ProjectCreationLocation,
  CreatedProjectOpen,
} from './projectCreationTypes';

type Worker = (
  action: CreationAction,
  input: unknown,
  authority?: CreationAuthority,
) => Promise<CreationReply>;
type Opened = { sessionId: string; recentProjectsUnavailable?: true };
interface Grant {
  id: string;
  epoch: number;
  sessionId: string | null;
  parent: string;
  identity: string;
  operationId: string;
  projectId: string;
  input?: ConfiguredProjectInput;
  authority?: CreationAuthority;
  pending?: Promise<ProjectCreationResult>;
  opened?: Opened;
}
const invalid = (): ProjectCreationResult => ({ state: 'rejected', code: 'invalid-request' });
function creationResult(reply: CreationReply): ProjectCreationResult {
  switch (reply.state) {
    case 'history-ready':
    case 'history':
    case 'history-compacted':
    case 'history-updated':
    case 'history-cleared':
      return { state: 'unknown', reason: 'unverified' };
    default:
      return reply;
  }
}
function request(raw: unknown, grant: Grant): ConfiguredProjectInput {
  if (
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    Object.keys(raw).some(
      (key) =>
        !['title', 'objectLanguages', 'workingLanguages', 'newLanguages', 'fieldValues'].includes(
          key,
        ),
    )
  )
    throw new Error('invalid creation fields');
  const input = checkConfiguredProject({
    ...raw,
    encodingVersion: 1,
    operationId: grant.operationId,
    projectId: grant.projectId,
    authorizedTarget: grant.parent,
  });
  const name = input.title.und ?? Object.values(input.title)[0]!;
  // The old import helper strips names and reuses existing directories; configured creation must refuse both.
  if (
    !name ||
    name === '.' ||
    name === '..' ||
    /[<>:"/\\|?*]|\p{Cc}/u.test(name) ||
    name.endsWith('.') ||
    Buffer.byteLength(name, 'utf8') > 255 ||
    /^(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(name)
  )
    throw new Error('invalid creation folder name');
  return structuredClone({ ...input, authorizedTarget: path.join(grant.parent, name) });
}

/** One active native grant per trusted window. No result automatically changes the live session. */
export class ProjectCreationHost {
  private readonly grants = new Map<number, Grant>();
  private readonly choosing = new Map<number, symbol>();
  constructor(
    private readonly userDataRoot: string,
    private readonly chooseParent: (owner: number) => Promise<string | null>,
    private readonly worker: Worker,
    private readonly onOpened: (sessionId: string) => void,
    private readonly rememberOpened: (opened: Opened) => Promise<Opened>,
  ) {}
  revokeOwner(owner: number): void {
    this.grants.delete(owner);
    this.choosing.delete(owner);
  }
  private current(owner: number, grant: Grant): boolean {
    return (
      this.grants.get(owner) === grant &&
      desktopSessionEpoch() === grant.epoch &&
      (liveDesktopSession()?.sessionId ?? null) === grant.sessionId
    );
  }
  private get(owner: number, id: unknown): Grant | undefined {
    const grant = this.grants.get(owner);
    return typeof id === 'string' && grant?.id === id ? grant : undefined;
  }
  async choose(owner: number, expectedSessionId: unknown): Promise<ProjectCreationLocation> {
    if (expectedSessionId !== null && (typeof expectedSessionId !== 'string' || !expectedSessionId))
      return { status: 'unavailable' };
    if ((liveDesktopSession()?.sessionId ?? null) !== expectedSessionId) return { status: 'stale' };
    const epoch = desktopSessionEpoch();
    const choice = Symbol();
    this.choosing.set(owner, choice);
    const current = () =>
      this.choosing.get(owner) === choice &&
      desktopSessionEpoch() === epoch &&
      (liveDesktopSession()?.sessionId ?? null) === expectedSessionId;
    try {
      if (!current()) return { status: 'stale' };
      const picked = await this.chooseParent(owner);
      if (!current()) return { status: 'stale' };
      if (picked === null) return { status: 'cancelled' };
      const parent = await fs.realpath(picked);
      const stat = await fs.stat(parent, { bigint: true });
      if (!current()) return { status: 'stale' };
      if (!stat.isDirectory()) return { status: 'unavailable' };
      const grant: Grant = {
        id: randomUUID(),
        epoch,
        sessionId: expectedSessionId,
        parent,
        identity: `${stat.dev}:${stat.ino}`,
        operationId: randomUUID(),
        projectId: randomUUID(),
      };
      this.grants.set(owner, grant);
      return { status: 'granted', grantId: grant.id, parentPath: parent };
    } catch {
      return current() ? { status: 'unavailable' } : { status: 'stale' };
    } finally {
      if (this.choosing.get(owner) === choice) this.choosing.delete(owner);
    }
  }
  async submit(owner: number, id: unknown, raw: unknown): Promise<ProjectCreationResult> {
    const grant = this.get(owner, id);
    if (!grant) return invalid();
    if (!this.current(owner, grant)) return { state: 'stale' };
    if (DESKTOP_PROJECT_USER_VERSION < 37) return { state: 'rejected', code: 'unsupported-format' };
    let input: ConfiguredProjectInput;
    try {
      input = request(raw, grant);
    } catch {
      return invalid();
    }
    if (grant.input && configuredProjectDigest(grant.input) !== configuredProjectDigest(input))
      return invalid();
    grant.input ??= input;
    if (grant.pending) return grant.pending;
    const pending = this.create(owner, grant);
    grant.pending = pending;
    try {
      return await pending;
    } finally {
      if (grant.pending === pending) delete grant.pending;
    }
  }
  private async create(owner: number, grant: Grant): Promise<ProjectCreationResult> {
    try {
      if (!grant.authority) {
        const prepared = await this.worker('prepare-history', {});
        if (!this.current(owner, grant)) return { state: 'stale' };
        if (prepared.state !== 'history-ready') return creationResult(prepared);
        grant.authority = {
          parent: grant.parent,
          identity: grant.identity,
          generation: prepared.generation,
        };
      }
      const reply = await this.worker('create', grant.input, grant.authority);
      return this.current(owner, grant) ? creationResult(reply) : { state: 'stale' };
    } catch {
      return this.current(owner, grant)
        ? { state: 'unknown', reason: 'unverified' }
        : { state: 'stale' };
    }
  }
  async command(owner: number, id: unknown, action: unknown): Promise<ProjectCreationResult> {
    const grant = this.get(owner, id);
    if (
      !grant?.input ||
      !grant.authority ||
      typeof action !== 'string' ||
      !['inspect', 'resume', 'cancel', 'abandon'].includes(action)
    )
      return invalid();
    if (action !== 'inspect' && !this.current(owner, grant)) return { state: 'stale' };
    if (grant.pending) return { state: 'unknown', reason: 'creator-busy' };
    try {
      const reply = await this.worker(
        action as 'inspect' | 'resume' | 'cancel' | 'abandon',
        grant.input,
        grant.authority,
      );
      return this.grants.get(owner) === grant &&
        (action === 'inspect' || this.current(owner, grant))
        ? creationResult(reply)
        : { state: 'stale' };
    } catch {
      return this.grants.get(owner) === grant &&
        (action === 'inspect' || this.current(owner, grant))
        ? { state: 'unknown', reason: 'unverified' }
        : { state: 'stale' };
    }
  }
  async open(owner: number, id: unknown): Promise<CreatedProjectOpen> {
    const grant = this.get(owner, id);
    if (!grant?.input || !grant.authority) return { status: 'not-ready' };
    if (grant.opened && liveDesktopSession()?.sessionId === grant.opened.sessionId)
      return { status: 'opened', ...grant.opened };
    if (!this.current(owner, grant)) return { status: 'stale' };
    if (grant.pending) return { status: 'not-ready' };
    try {
      const result = await this.worker('inspect', grant.input, grant.authority);
      if (!this.current(owner, grant)) return { status: 'stale' };
      if (
        result.state !== 'committed' ||
        result.needsCleanup ||
        result.result.project.id !== grant.projectId
      )
        return { status: 'not-ready' };
      const folder = grant.input.authorizedTarget;
      const opened = openPreparedDesktopSession(
        folder,
        [folder],
        { dir: projectBackupDir(this.userDataRoot, folder) },
        grant.projectId,
      );
      grant.opened = opened;
      this.onOpened(opened.sessionId);
      const remembered = await this.rememberOpened(opened);
      if (liveDesktopSession()?.sessionId !== opened.sessionId || this.grants.get(owner) !== grant)
        return { status: 'stale' };
      grant.opened = remembered;
      return { status: 'opened', ...remembered };
    } catch {
      return this.current(owner, grant) ? { status: 'unavailable' } : { status: 'stale' };
    }
  }
}
