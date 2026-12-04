import { useEffect, useRef } from 'react';

interface Selection {
  start: number | null;
  end: number | null;
}
interface Change {
  key: string;
  field: object;
  at: number;
  before: Selection | null;
  after: Selection;
  inputType: string;
}
/** Input-event boundaries, independent of the 500ms save timer. */
export class TextInputGroups {
  private id = '';
  private previous: Change | null = null;
  private boundary = true;
  private composing = false;
  private endedComposition = false;
  current(key: string, field: object): string | null {
    return this.previous?.key === key && this.previous.field === field ? this.id : null;
  }
  break(): void {
    this.boundary = true;
  }
  composition(active: boolean): void {
    if (active) this.boundary = true;
    else this.endedComposition = true;
    this.composing = active;
  }
  next(change: Change): string {
    const previous = this.previous;
    const compositionInput = change.inputType.includes('Composition');
    const paste = change.inputType === 'insertFromPaste';
    const moved =
      change.before !== null &&
      previous !== null &&
      (change.before.start !== previous.after.start || change.before.end !== previous.after.end);
    if (
      this.boundary ||
      previous?.key !== change.key ||
      previous?.field !== change.field ||
      (!this.composing &&
        !compositionInput &&
        (moved || change.at - (previous?.at ?? 0) > 1000 || paste || this.endedComposition))
    )
      this.id = crypto.randomUUID();
    this.previous = change;
    this.boundary = paste;
    if (!compositionInput && !this.composing) this.endedComposition = false;
    return this.id;
  }
}

export function useDesktopTextInputGroups() {
  const groups = useRef(new TextInputGroups());
  const before = useRef<{
    field: EventTarget | null;
    selection: Selection;
    inputType: string;
  } | null>(null);
  useEffect(() => {
    const onBefore = (event: Event) => {
      const field = event.target;
      if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
      before.current = {
        field,
        selection: { start: field.selectionStart, end: field.selectionEnd },
        inputType: (event as InputEvent).inputType,
      };
    };
    const start = () => groups.current.composition(true);
    const end = () => groups.current.composition(false);
    const blur = () => groups.current.break();
    document.addEventListener('beforeinput', onBefore, true);
    document.addEventListener('compositionstart', start, true);
    document.addEventListener('compositionend', end, true);
    document.addEventListener('blur', blur, true);
    return () => {
      document.removeEventListener('beforeinput', onBefore, true);
      document.removeEventListener('compositionstart', start, true);
      document.removeEventListener('compositionend', end, true);
      document.removeEventListener('blur', blur, true);
    };
  }, []);
  return (key: string): { groupId?: string } => {
    const field = document.activeElement;
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return {};
    const event = before.current?.field === field ? before.current : null;
    before.current = null;
    const current = groups.current.current(key, field);
    if (!event && current) return { groupId: current };
    return {
      groupId: groups.current.next({
        key,
        field,
        at: Date.now(),
        before: event?.selection ?? null,
        after: { start: field.selectionStart, end: field.selectionEnd },
        inputType: event?.inputType ?? '',
      }),
    };
  };
}
