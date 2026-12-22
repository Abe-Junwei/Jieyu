import { canMove, move } from './desktopMotion';

type Kind = 'dialog' | 'menu';
const exits = new Map<Kind, HTMLElement>();
const generation = { dialog: 0, menu: 0 };

/** Never duplicate live media, sensitive inputs, IDs, form ownership or dialog/menu semantics. */
export function exitCopy(source: HTMLElement) {
  if (
    source.getElementsByTagName('*').length > 600 ||
    source.querySelector(
      'audio,video,img,iframe,canvas,object,embed,script,input[type=password],input[type=file]',
    )
  )
    return;
  const copy = source.cloneNode(true) as HTMLElement;
  // cloneNode uses the default selection. Preserve live selections by index, even
  // when labels share a value or the original select has no selection.
  const selects = copy.querySelectorAll('select');
  source.querySelectorAll('select').forEach((select, i) => {
    const target = selects[i]!;
    if (select.multiple) {
      for (const option of select.options) target.options[option.index]!.selected = option.selected;
    } else target.selectedIndex = select.selectedIndex;
  });
  copy.inert = true;
  copy.setAttribute('aria-hidden', 'true');
  copy.dataset.motionExit = '';
  for (const el of [copy, ...copy.querySelectorAll('*')]) {
    for (const attr of [
      'id',
      'name',
      'form',
      'autofocus',
      'role',
      'aria-modal',
      'data-testid',
      'accesskey',
      'data-layer-id',
      'data-node',
      'data-manuscript-id',
      'data-asset-id',
    ])
      el.removeAttribute(attr);
  }
  return copy;
}

export function clearExit(kind: Kind) {
  generation[kind]++;
  exits.get(kind)?.remove();
  exits.delete(kind);
}

/** The real portal disappears immediately. Its inert copy only paints the remaining frames. */
export function dismissVisual(node: HTMLElement, kind: Kind) {
  clearExit(kind);
  if (!canMove() || node.classList.contains('dialog-overlay-opaque')) return;
  const rect = node.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const copy = exitCopy(node);
  if (!copy) return;
  const opacity = getComputedStyle(node).opacity;
  const ticket = generation[kind];
  if (kind === 'menu') {
    Object.assign(copy.style, {
      position: 'fixed',
      top: rect.top + 'px',
      left: rect.left + 'px',
      width: rect.width + 'px',
      height: rect.height + 'px',
      transform: 'none',
      margin: '0',
    });
  }
  const panel = node.querySelector<HTMLElement>(':scope > .dialog-card,:scope > .modal-panel-host');
  const scale = panel ? getComputedStyle(panel).scale : 'none';
  const scrolls: Array<() => void> = [];
  const { scrollTop, scrollLeft } = node;
  if (scrollTop || scrollLeft) scrolls.push(() => copy.scrollTo(scrollLeft, scrollTop));
  const targets = copy.querySelectorAll('*');
  node.querySelectorAll('*').forEach((el, i) => {
    const { scrollTop, scrollLeft } = el;
    if (scrollTop || scrollLeft) scrolls.push(() => targets[i]?.scrollTo(scrollLeft, scrollTop));
  });
  queueMicrotask(() => {
    if (node.isConnected || !canMove() || generation[kind] !== ticket) return;
    exits.set(kind, copy);
    document.body.append(copy);
    for (const restore of scrolls) restore();
    const end = () => {
      copy.remove();
      if (exits.get(kind) === copy) exits.delete(kind);
    };
    if (
      panel &&
      !panel.classList.contains('desktop-creation-dialog') &&
      copy.firstElementChild instanceof HTMLElement
    )
      move(copy.firstElementChild, [{ scale }, { scale: '.985' }]);
    const fade = move(copy, [{ opacity }, { opacity: 0 }]);
    if (fade) void fade.finished.then(end, end);
    else end();
  });
}

export function overlayMotion(node: HTMLDivElement | null) {
  if (!node) return;
  clearExit('dialog');
  clearExit('menu');
  return () => dismissVisual(node, 'dialog');
}
