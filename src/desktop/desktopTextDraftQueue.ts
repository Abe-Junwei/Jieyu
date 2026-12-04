import type { DesktopTextDraft } from './desktopTextDraft';

/** Completed input groups waiting for the one in-flight save; never persisted as project history. */
export class DesktopTextDraftQueue {
  private pending: DesktopTextDraft[] = [];
  private committed = new Map<string, string>();
  get hasPending(): boolean {
    return this.pending.length > 0;
  }
  boundary(previous: DesktopTextDraft | null, next: DesktopTextDraft, baseBody: string): boolean {
    if (previous === null || !this.committed.has(next.unitId))
      this.committed.set(next.unitId, baseBody);
    if (!previous?.groupId || !next.groupId || previous.groupId === next.groupId) return false;
    const last = this.pending.at(-1);
    if (last?.groupId === previous.groupId && last.unitId === previous.unitId)
      this.pending[this.pending.length - 1] = { ...previous };
    else this.pending.push({ ...previous });
    return true;
  }
  first(fallback: DesktopTextDraft | null): DesktopTextDraft | null {
    return this.pending[0] ?? fallback;
  }
  forSave(draft: DesktopTextDraft, latest: DesktopTextDraft | null): DesktopTextDraft {
    const baseBody = this.committed.get(draft.unitId);
    if (draft.draftBasis || !draft.groupId || baseBody === undefined) return draft;
    const rawInput =
      latest?.unitId === draft.unitId && latest.text !== draft.text ? latest.text : undefined;
    return { ...draft, draftBasis: { baseBody, ...(rawInput === undefined ? {} : { rawInput }) } };
  }
  succeeded(draft: DesktopTextDraft): void {
    this.committed.set(draft.unitId, draft.text);
    const first = this.pending[0];
    if (
      first?.unitId === draft.unitId &&
      first.text === draft.text &&
      first.groupId === draft.groupId
    )
      this.pending.shift();
  }
  clear(): void {
    this.pending = [];
    this.committed.clear();
  }
}
