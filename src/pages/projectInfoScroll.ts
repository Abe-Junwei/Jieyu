// A short page can lose most of its scroll range when the sticky summary collapses.
// Only collapse if the remaining content can still scroll past the threshold.
export function updateSummary(pane: HTMLElement) {
  const threshold = 48;
  if (pane.scrollTop <= threshold) {
    pane.dataset.scrolled = 'false';
  } else if (pane.dataset.scrolled !== 'true') {
    const title = pane.querySelector<HTMLElement>('.info-title, .directory-language-heading');
    if (pane.scrollHeight - pane.clientHeight > threshold + (title?.offsetHeight ?? 0))
      pane.dataset.scrolled = 'true';
  }
}

export function revealGrowingField(target: EventTarget) {
  if (!(target instanceof HTMLTextAreaElement)) return;
  // Native caret scrolling runs before the auto-sized field and sticky footer settle.
  requestAnimationFrame(() => {
    if (document.activeElement !== target) return;
    const bar = target
      .closest('.directory-content, .info-detail')
      ?.querySelector('.form-action-bar');
    if (bar && target.getBoundingClientRect().bottom > bar.getBoundingClientRect().top)
      target.scrollIntoView?.({ block: 'nearest' });
  });
}
