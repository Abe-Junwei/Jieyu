export interface FormTextSelection {
  body: string;
  start: number;
  end: number;
}

export function readCardFormSelection(
  target: EventTarget | null | undefined,
  card: EventTarget | null | undefined,
): FormTextSelection | undefined {
  if (!(card instanceof HTMLElement)) return undefined;
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    const { value: body, selectionStart: start, selectionEnd: end } = target;
    return start !== null && end !== null && end > start ? { body, start, end } : undefined;
  }
  const bodyElement =
    (target instanceof Element ? target.closest('[data-form-body]') : null) ??
    card.querySelector(':scope > .timeline-annotation-text');
  const selection = card.ownerDocument.getSelection();
  if (
    !bodyElement ||
    !card.contains(bodyElement) ||
    !selection ||
    selection.isCollapsed ||
    selection.rangeCount !== 1
  )
    return undefined;
  const selected = selection.getRangeAt(0);
  if (
    !bodyElement.contains(selected.startContainer) ||
    !bodyElement.contains(selected.endContainer)
  )
    return undefined;
  const before = selected.cloneRange();
  before.selectNodeContents(bodyElement);
  before.setEnd(selected.startContainer, selected.startOffset);
  const start = before.toString().length;
  const end = start + selected.toString().length;
  return end > start ? { body: bodyElement.textContent ?? '', start, end } : undefined;
}
