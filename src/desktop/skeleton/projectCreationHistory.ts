import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import {
  CreationFiles,
  existsEntry,
  assertRegularFile,
  syncPath,
  UUID,
  readCreationTerminal,
} from './projectCreationFiles';
import type { ConfiguredProjectInput } from '../../db/desktop/projectCreation';
import type { CreationAuthority, CreationRecord, CreationTerminal } from './projectCreationFiles';
import { hasCommittedCreation } from './projectCreationDatabase';

const RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
const RESERVED = new Set([
  'generation.json',
  'coordinator.sqlite',
  'coordinator.sqlite-journal',
  'coordinator.sqlite-wal',
  'coordinator.sqlite-shm',
]);
interface Generation {
  schemaVersion: 1;
  generation: string;
  pendingClear?: string[];
}
export interface CreationHistoryEntry {
  key: string;
  operationId: string | null;
  files: string[];
  state: 'terminal' | 'unresolved' | 'unknown';
  outcome?: CreationTerminal['state'];
  terminalAt?: number;
  digest?: string | null;
  title?: Record<string, string>;
  target?: string;
}
export interface CreationHistorySnapshot {
  generation: string;
  revision: string;
  entries: CreationHistoryEntry[];
}
export interface CreationHistoryReview {
  generation: string;
  revision: string;
}

/** Private host commands only. All callers share the creator's OS-backed coordination lock. */
export class CreationHistory {
  constructor(
    private readonly files: CreationFiles,
    private readonly checkpoint?: (step: string) => void,
  ) {}
  private generationFile() {
    return path.join(this.files.root, 'generation.json');
  }
  private names() {
    return fs
      .readdirSync(this.files.root)
      .filter((name) => !RESERVED.has(name))
      .sort();
  }
  private readGeneration(): Generation {
    const file = this.generationFile();
    assertRegularFile(file);
    const value = JSON.parse(fs.readFileSync(file, 'utf8')) as Generation;
    if (
      Object.keys(value).some(
        (key) => !['schemaVersion', 'generation', 'pendingClear'].includes(key),
      ) ||
      value.schemaVersion !== 1 ||
      !UUID.test(value.generation) ||
      (value.pendingClear !== undefined &&
        (!Array.isArray(value.pendingClear) ||
          value.pendingClear.some(
            (name) =>
              typeof name !== 'string' ||
              !name ||
              name === '.' ||
              name === '..' ||
              path.basename(name) !== name ||
              RESERVED.has(name),
          )))
    )
      throw new Error('creation generation is unreadable');
    return value;
  }
  private finishClear(value: Generation) {
    if (!value.pendingClear) return;
    for (const name of value.pendingClear) {
      const file = path.join(this.files.root, name);
      if (!existsEntry(file)) continue;
      if (fs.lstatSync(file).isDirectory())
        throw new Error('unexpected creation history directory');
      fs.unlinkSync(file);
      this.checkpoint?.('history-entry-removed');
    }
    syncPath(this.files.root);
    this.files.save(this.generationFile(), { schemaVersion: 1, generation: value.generation });
  }
  /** Called only while issuing a new native grant, never as a fallback for an expired command. */
  prepare(): string {
    return this.files.locked(() => {
      if (!existsEntry(this.generationFile())) {
        if (this.names().length) throw new Error('creation generation is missing');
        this.files.save(
          this.generationFile(),
          { schemaVersion: 1, generation: randomUUID() },
          true,
        );
      }
      const value = this.readGeneration();
      this.finishClear(value);
      return value.generation;
    });
  }
  locked<T>(generation: string, run: () => T): T {
    return this.files.locked(() => {
      const value = this.readGeneration();
      if (!UUID.test(generation ?? '') || generation !== value.generation)
        throw new Error('creation generation expired');
      this.finishClear(value);
      return run();
    });
  }
  authorized<T>(input: ConfiguredProjectInput, authority: CreationAuthority, run: () => T): T {
    return this.locked(authority.generation, () => {
      this.files.authorize(input, authority);
      return run();
    });
  }
  private inventory(generation: string): CreationHistorySnapshot {
    const hash = createHash('sha256').update(generation);
    const groups = new Map<string, CreationHistoryEntry>();
    for (const name of this.names()) {
      const file = path.join(this.files.root, name);
      const stat = fs.lstatSync(file);
      let fingerprint: string | number[] = [stat.mode, stat.ino, stat.size, stat.mtimeMs];
      try {
        if (stat.isFile() && !stat.isSymbolicLink())
          fingerprint = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
      } catch {
        /* Unreadable bytes remain an explicit unknown item, never an implicit terminal. */
      }
      hash.update(JSON.stringify([name, fingerprint]));
      const match = /^([0-9a-f-]{36})(?:\.terminal)?\.json$/i.exec(name);
      const operationId = match && UUID.test(match[1]!) ? match[1]! : null;
      const key = operationId ?? name;
      const entry = groups.get(key) ?? { key, operationId, files: [], state: 'unknown' };
      entry.files.push(name);
      groups.set(key, entry);
    }
    for (const entry of groups.values()) {
      if (!entry.operationId) continue;
      try {
        const end = this.terminal(entry.operationId);
        if (end) {
          let fullDigest: string | undefined;
          try {
            const raw = JSON.parse(
              fs.readFileSync(path.join(this.files.root, `${entry.operationId}.json`), 'utf8'),
            ) as CreationRecord;
            const full = this.files.read(raw.input);
            fullDigest = full.digest;
            Object.assign(entry, { title: full.input.title, target: full.input.authorizedTarget });
          } catch {
            /* An independent terminal can close an unreadable original intent. */
          }
          if (fullDigest && end.digest !== null && fullDigest !== end.digest)
            throw new Error('creation terminal conflicts');
          Object.assign(entry, {
            state: 'terminal',
            outcome: end.state,
            terminalAt: end.terminalAt,
            digest: end.digest,
          });
          continue;
        }
        const record = this.files.readOperation(entry.operationId);
        Object.assign(entry, { title: record.input.title, target: record.input.authorizedTarget });
        if (record.published && record.cancelled) throw new Error('creation terminal conflicts');
        if ((record.published || record.cancelled) && record.terminalAt !== undefined)
          Object.assign(entry, {
            state: 'terminal',
            outcome: record.cancelled ? 'cancelled' : 'closed-committed',
            terminalAt: record.terminalAt,
            digest: record.digest,
          });
        else entry.state = 'unresolved';
      } catch {
        /* Broken records remain visible and cannot be aged out. */
      }
    }
    return { generation, revision: hash.digest('hex'), entries: [...groups.values()] };
  }
  private terminal(operationId: string): CreationTerminal | null {
    return readCreationTerminal(
      path.join(this.files.root, `${operationId}.terminal.json`),
      operationId,
    );
  }
  list(generation: string): CreationHistorySnapshot {
    return this.locked(generation, () => this.inventory(generation));
  }
  read(review: CreationHistoryReview, operationId: string): CreationRecord {
    return this.locked(review.generation, () => {
      if (!this.reviewed(review).entries.some((entry) => entry.operationId === operationId))
        throw new Error('creation history item missing');
      return this.files.readOperation(operationId);
    });
  }
  private reviewed(review: CreationHistoryReview) {
    const snapshot = this.inventory(review.generation);
    if (snapshot.revision !== review.revision) throw new Error('creation history review expired');
    return snapshot;
  }
  abandon(review: CreationHistoryReview, operationId: string) {
    return this.locked(review.generation, () => {
      const entry = this.reviewed(review).entries.find((item) => item.operationId === operationId);
      if (!entry || !UUID.test(operationId)) throw new Error('creation history item missing');
      if (entry.state === 'terminal') return;
      // Null digest explicitly means the original request is unreadable; close this ID for all payloads.
      let digest: string | null = null;
      let committed = false;
      try {
        const candidate = JSON.parse(
          fs.readFileSync(path.join(this.files.root, `${operationId}.json`), 'utf8'),
        ) as CreationRecord;
        if (candidate.input.operationId === operationId) {
          const record = this.files.read(candidate.input);
          digest = record.digest;
          committed = hasCommittedCreation(this.files, record);
        }
      } catch {
        /* Never guess a target or overwrite a damaged intent. */
      }
      if (committed) throw new Error('creation is committed; resume its cleanup');
      this.files.save(
        path.join(this.files.root, `${operationId}.terminal.json`),
        {
          schemaVersion: 1,
          operationId,
          digest,
          state: 'abandoned',
          terminalAt: Date.now(),
        },
        true,
      );
    });
  }
  compact(generation: string): number {
    return this.locked(generation, () => {
      let count = 0;
      for (const entry of this.inventory(generation).entries) {
        if (
          entry.state !== 'terminal' ||
          entry.terminalAt === undefined ||
          Date.now() - entry.terminalAt < RETENTION_MS
        )
          continue;
        const file = path.join(this.files.root, `${entry.operationId}.json`);
        if (!existsEntry(file)) continue;
        const end = this.terminal(entry.operationId!);
        if (!end)
          this.files.save(
            path.join(this.files.root, `${entry.operationId}.terminal.json`),
            {
              schemaVersion: 1,
              operationId: entry.operationId,
              digest: entry.digest,
              state: entry.outcome,
              terminalAt: entry.terminalAt,
            },
            true,
          );
        this.checkpoint?.('history-tombstone');
        assertRegularFile(file);
        fs.unlinkSync(file);
        syncPath(this.files.root);
        count++;
      }
      return count;
    });
  }
  clear(review: CreationHistoryReview, abandonUnknown: string[]): void {
    this.locked(review.generation, () => {
      const snapshot = this.reviewed(review);
      if (snapshot.entries.some((entry) => entry.state === 'unresolved'))
        throw new Error('unresolved creations must be resolved or abandoned first');
      const unknown = snapshot.entries
        .filter((entry) => entry.state === 'unknown')
        .map((entry) => entry.key)
        .sort();
      if (JSON.stringify(unknown) !== JSON.stringify([...new Set(abandonUnknown)].sort()))
        throw new Error('unknown creation records require individual acknowledgement');
      const names = snapshot.entries.flatMap((entry) => entry.files);
      if (names.some((name) => fs.lstatSync(path.join(this.files.root, name)).isDirectory()))
        throw new Error('unexpected creation history directory');
      const next: Generation = { schemaVersion: 1, generation: randomUUID(), pendingClear: names };
      this.files.save(this.generationFile(), next);
      this.checkpoint?.('history-generation-rotated');
      this.finishClear(next);
    });
  }
}
