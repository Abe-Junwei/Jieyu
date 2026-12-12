import type { ChangeEvent } from 'react';
import type { TextReplacement } from '../db/desktop/textLanguageRanges';
export interface NativeTextEdit {
  inputType: string;
  data: string | null;
  caret: number;
}
export function nativeTextEdit(
  event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
): NativeTextEdit | undefined {
  if (
    typeof InputEvent === 'undefined' ||
    !(event.nativeEvent instanceof InputEvent) ||
    event.currentTarget.selectionStart === null
  )
    return;
  return {
    inputType: event.nativeEvent.inputType,
    data: event.nativeEvent.data,
    caret: event.currentTarget.selectionStart,
  };
}
/** Native post-input caret plus inserted data identifies a single edit, including repeated text. */
export function nativeTextReplacement(
  before: string,
  after: string,
  input: NativeTextEdit | undefined,
): TextReplacement | undefined {
  if (!input) return;
  const inserted =
    input.inputType === 'insertText' && input.data !== null
      ? input.data
      : input.inputType.startsWith('delete') && before.length > after.length
        ? ''
        : undefined;
  if (inserted === undefined) return;
  const start = input.caret - inserted.length,
    end = start + before.length - after.length + inserted.length;
  if (
    start < 0 ||
    end < start ||
    end > before.length ||
    before.slice(0, start) + inserted + before.slice(end) !== after
  )
    return;
  return { start, end, text: inserted };
}
