import type { DesktopTextDraft, DraftStore, StoredTextDraft } from './desktopTextDraft';

/** Dispatch keystrokes immediately, but keep writes on either side of a delete separate. */
export class DesktopDraftRecovery {
  reverting: DesktopTextDraft | null = null;
  private readonly pending = new Set<Promise<unknown>>();
  private deleting: Promise<unknown> | null = null;
  private removal?: { draft: DesktopTextDraft; result: Promise<boolean> };

  afterWrites<T>(write: () => Promise<T>): Promise<T> {
    return this.pending.size ? Promise.allSettled(this.pending).then(write) : write();
  }

  private track(next: Promise<unknown>) {
    this.pending.add(next);
    const done = () => {
      this.pending.delete(next);
      if (this.deleting === next) this.deleting = null;
    };
    void next.then(done, done);
    return next;
  }

  persist(store: DraftStore | undefined, row: StoredTextDraft) {
    if (!store) return Promise.resolve();
    const write = () => store.persist(row);
    return this.track(this.deleting ? this.deleting.then(write, write) : write());
  }

  discard(store: DraftStore | undefined, unitId: string) {
    this.deleting = this.afterWrites(async () => store?.discard(unitId));
    return this.track(this.deleting);
  }

  revert(store: DraftStore | undefined, draft: DesktopTextDraft, finish: (ok: boolean) => void) {
    if (this.removal?.draft === draft) return this.removal.result;
    const result = this.discard(store, draft.unitId)
      .then(
        () => true,
        () => false,
      )
      .then((ok) => {
        if (this.removal?.draft === draft) delete this.removal;
        if (this.reverting === draft) finish(ok);
        return ok;
      });
    this.removal = { draft, result };
    return result;
  }
}
