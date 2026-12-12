import type { UnitTextBasis } from '../db/desktop/unitTextIdentity';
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
    const rawInput =
      latest?.unitId === draft.unitId && latest.text !== draft.text ? latest.text : undefined;
    return rawInput === undefined ? draft : { ...draft, carryRawInput: rawInput };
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
  advance(unitId: string, basis: UnitTextBasis): void {
    this.pending = this.pending.map((d) => {
      if (d.unitId !== unitId) return d;
      const { replacement: _replacement, ...next } = d;
      return { ...next, draftBasis: basis };
    });
  }
  clear(): void {
    this.pending = [];
    this.committed.clear();
  }
}
