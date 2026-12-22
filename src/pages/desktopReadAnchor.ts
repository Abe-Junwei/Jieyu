/** Keep the focused row (or the first visible one behind Settings) at its viewport offset. */
export function desktopReadAnchor() {
  const page = document.querySelector<HTMLElement>('.app-main .desktop-project-read');
  const main = page?.closest<HTMLElement>('.app-main');
  if (!page || !main) return;
  const bounds = main.getBoundingClientRect();
  const visible = (element: Element) => {
    const rect = element.getBoundingClientRect();
    return rect.top < bounds.bottom && rect.bottom > bounds.top;
  };
  const focused = document.activeElement;
  const anchor =
    focused && page.contains(focused) && visible(focused)
      ? focused
      : Array.from(page.querySelectorAll('button, input, textarea, select')).find(visible);
  if (!anchor) return;
  const top = anchor.getBoundingClientRect().top;
  return () => {
    if (page.contains(anchor) && page.isConnected)
      main.scrollTop += anchor.getBoundingClientRect().top - top;
  };
}
