import type { DesktopTextDraft, DraftStore, StoredTextDraft } from './desktopTextDraft';

/** Serialize recovery writes with deletes, without waiting for formal text saves. */
export class DesktopDraftRecovery {
  reverting: DesktopTextDraft | null = null;
  private tail: Promise<unknown> | null = null;
  private removal?: { draft: DesktopTextDraft; result: Promise<boolean> };

  private enqueue(work: () => Promise<unknown>) {
    const next = this.afterWrites(work);
    this.tail = next;
    const done = () => {
      if (this.tail === next) this.tail = null;
    };
    void next.then(done, done);
    return next;
  }

  afterWrites<T>(write: () => Promise<T>): Promise<T> {
    return this.tail ? this.tail.then(write, write) : write();
  }

  persist(store: DraftStore | undefined, row: StoredTextDraft) {
    return store ? this.enqueue(async () => store.persist(row)) : Promise.resolve();
  }

  discard(store: DraftStore | undefined, unitId: string) {
    return this.enqueue(async () => store?.discard(unitId));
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
