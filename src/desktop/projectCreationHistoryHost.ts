import { randomUUID } from 'node:crypto';
import { desktopSessionEpoch, liveDesktopSession } from '../db/desktop/projectSession';
import type {
  CreationHistoryReview,
  CreationHistoryEntry,
} from './skeleton/projectCreationHistory';
import type { ProjectCreationHost, ProjectCreationWorker } from './projectCreationHost';
import type {
  ProjectCreationHistoryView,
  ProjectCreationHistoryResult,
  ProjectCreationHistoryChange,
  ProjectCreationRecovery,
} from './projectCreationTypes';

interface Review {
  id: string;
  epoch: number;
  sessionId: string | null;
  review: CreationHistoryReview;
  entries: CreationHistoryEntry[];
}
/** Window-held review capabilities; renderer receives no generation, revision or worker command. */
export class ProjectCreationHistoryHost {
  private readonly reviews = new Map<number, Review>();
  private readonly requests = new Map<number, symbol>();
  constructor(
    private readonly worker: ProjectCreationWorker,
    private readonly creation: ProjectCreationHost,
  ) {}
  revokeOwner(owner: number): void {
    this.reviews.delete(owner);
    this.requests.delete(owner);
  }
  private current(owner: number, ticket: symbol, epoch: number, sessionId: string | null): boolean {
    return (
      this.requests.get(owner) === ticket &&
      desktopSessionEpoch() === epoch &&
      (liveDesktopSession()?.sessionId ?? null) === sessionId
    );
  }
  private get(owner: number, id: unknown): Review | undefined {
    const value = this.reviews.get(owner);
    return typeof id === 'string' &&
      value?.id === id &&
      desktopSessionEpoch() === value.epoch &&
      (liveDesktopSession()?.sessionId ?? null) === value.sessionId
      ? value
      : undefined;
  }
  async list(owner: number): Promise<ProjectCreationHistoryResult> {
    if (this.requests.has(owner)) return { status: 'unavailable' };
    const ticket = Symbol();
    const epoch = desktopSessionEpoch();
    const sessionId = liveDesktopSession()?.sessionId ?? null;
    this.requests.set(owner, ticket);
    try {
      const prepared = await this.worker('prepare-history', {});
      if (!this.current(owner, ticket, epoch, sessionId)) return { status: 'stale' };
      if (prepared.state !== 'history-ready') return { status: 'unavailable' };
      const result = await this.worker('list-history', { generation: prepared.generation });
      if (!this.current(owner, ticket, epoch, sessionId)) return { status: 'stale' };
      if (result.state !== 'history') return { status: 'unavailable' };
      const id = randomUUID();
      this.reviews.set(owner, {
        id,
        epoch,
        sessionId,
        review: { generation: result.snapshot.generation, revision: result.snapshot.revision },
        entries: result.snapshot.entries,
      });
      const view: ProjectCreationHistoryView = {
        reviewId: id,
        entries: result.snapshot.entries.map(
          ({ files: _files, digest: _digest, ...entry }) => entry,
        ),
      };
      return { status: 'ready', view };
    } catch {
      return { status: 'unavailable' };
    } finally {
      if (this.requests.get(owner) === ticket) this.requests.delete(owner);
    }
  }
  async change(
    owner: number,
    id: unknown,
    action: unknown,
    value: unknown,
  ): Promise<ProjectCreationHistoryChange> {
    const review = this.get(owner, id);
    if (!review) return { status: 'stale' };
    if (this.requests.has(owner)) return { status: 'unavailable' };
    if (typeof action !== 'string' || !['compact', 'abandon', 'clear'].includes(action))
      return { status: 'unavailable' };
    let extra: Record<string, unknown> = {};
    if (action === 'abandon') {
      const entry = review.entries.find(
        (entry) => entry.operationId === value && entry.state !== 'terminal',
      );
      if (!entry) return { status: 'unavailable' };
      extra = { operationId: entry.operationId };
    } else if (action === 'clear') {
      if (
        !Array.isArray(value) ||
        value.some((key) => typeof key !== 'string') ||
        review.entries.some((entry) => entry.state === 'unresolved')
      )
        return { status: 'unavailable' };
      const unknown = review.entries
        .filter((entry) => entry.state === 'unknown')
        .map((entry) => entry.key)
        .sort();
      if (JSON.stringify(unknown) !== JSON.stringify([...new Set(value)].sort()))
        return { status: 'unavailable' };
      extra = { abandonUnknown: value };
    } else if (value !== undefined) return { status: 'unavailable' };
    const ticket = Symbol();
    this.requests.set(owner, ticket);
    try {
      const result = await this.worker(
        action === 'compact'
          ? 'compact-history'
          : action === 'abandon'
            ? 'abandon-history'
            : 'clear-history',
        { ...review.review, ...extra },
      );
      if (!this.current(owner, ticket, review.epoch, review.sessionId)) return { status: 'stale' };
      return {
        status: ['history-compacted', 'history-updated', 'history-cleared'].includes(result.state)
          ? 'updated'
          : 'unavailable',
      };
    } catch {
      return { status: 'unavailable' };
    } finally {
      if (this.requests.get(owner) === ticket) {
        this.requests.delete(owner);
        this.reviews.delete(owner);
      }
    }
  }
  async recover(owner: number, id: unknown, key: unknown): Promise<ProjectCreationRecovery> {
    const review = this.get(owner, id);
    if (!review) return { status: 'stale' };
    if (this.requests.has(owner)) return { status: 'unavailable' };
    const entry = review.entries.find((entry) => entry.key === key);
    if (!entry?.operationId || entry.state === 'unknown') return { status: 'unavailable' };
    const ticket = Symbol();
    this.requests.set(owner, ticket);
    try {
      const result = await this.worker('read-history', {
        ...review.review,
        operationId: entry.operationId,
      });
      if (!this.current(owner, ticket, review.epoch, review.sessionId)) return { status: 'stale' };
      if (result.state !== 'history-request') return { status: 'unavailable' };
      return await this.creation.recover(owner, review.sessionId, result, review.review.generation);
    } catch {
      return { status: 'unavailable' };
    } finally {
      if (this.requests.get(owner) === ticket) this.requests.delete(owner);
    }
  }
}
