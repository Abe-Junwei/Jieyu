// Keep native animations local to the desktop renderer. CSS handles the same two preferences.
const running = new Set<Animation>();
let system: MediaQueryList | undefined;
let enabled = false;

export function installDesktopMotion() {
  enabled = true;
  system = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const stop = () => {
    if (!canMove()) for (const animation of running) animation.cancel();
  };
  system?.addEventListener?.('change', stop);
  new MutationObserver(stop).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class'],
  });
}

export function canMove() {
  return (
    enabled &&
    typeof Element.prototype.animate === 'function' &&
    !system?.matches &&
    !document.documentElement.classList.contains('jieyu-reduced-motion')
  );
}

export function move(node: HTMLElement, frames: Keyframe[], pace: 'fast' | 'normal' = 'fast') {
  if (!canMove()) return;
  const duration = parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--duration-' + pace),
  );
  if (!(duration > 0)) return;
  // Inert exit copies must retain their last frame until the removal callback runs.
  const animation = node.animate(frames, {
    duration,
    easing: 'ease-out',
    fill: node.hasAttribute('data-motion-exit') ? 'forwards' : 'none',
  });
  running.add(animation);
  const done = () => running.delete(animation);
  void animation.finished.then(done, done);
  return animation;
}
