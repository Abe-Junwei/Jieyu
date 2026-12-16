import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { canMove, move } from '../../hooks/ui/desktopMotion';

// A growing fold may fill the sidebar even when its list has just one row.
// Animate only the occupied space, capped at the scroll viewport for long lists.
function expandedHeight(el: HTMLElement) {
  const viewport = el.offsetHeight;
  if (getComputedStyle(el).flexGrow === '0') return viewport;
  // An overflowing list already fills the viewport. Growing it to its intrinsic
  // height for measurement would clamp scrollTop to zero before the first frame.
  const list = el.lastElementChild;
  if (list && list.scrollHeight > list.clientHeight) return viewport;
  el.style.flex = 'none';
  const content = el.offsetHeight;
  el.style.removeProperty('flex');
  return Math.min(viewport, content);
}

/** Only retain a closing body while it is visible. Keep filter shortcuts mounted even when folded. */
export function MotionFold({
  open,
  children,
  persistent,
}: {
  open: boolean;
  children: ReactNode | (() => ReactNode);
  persistent?: ReactNode;
}) {
  const [retained, setRetained] = useState(open);
  const root = useRef<HTMLDivElement>(null);
  const last = useRef(open);
  const fade = useRef<Animation | undefined>(undefined);
  const active = useRef<Animation | undefined>(undefined);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    if (!open && !retained) {
      // Persistent shortcuts stay mounted. Clear the clip only once React has hidden the body.
      delete el.dataset.moving;
      return;
    }
    if (last.current === open) return;
    last.current = open;
    const previous = active.current;
    const start = previous ? el.offsetHeight : open ? 0 : expandedHeight(el);
    const opacity = previous ? getComputedStyle(el).opacity : open ? '0' : '1';
    previous?.cancel();
    fade.current?.cancel();
    active.current = undefined;
    delete el.dataset.moving;
    if (!canMove()) {
      setRetained(open);
      return;
    }
    const end = open ? expandedHeight(el) : 0;
    const animation = move(el, [{ height: start + 'px' }, { height: end + 'px' }], 'normal');
    if (!animation) {
      setRetained(open);
      return;
    }
    // Keep the last height until flex layout resumes. An intervening auto-height
    // frame would expand the scroll viewport and reset its scroll position.
    if (open) animation.effect?.updateTiming({ fill: 'forwards' });
    fade.current = move(el, [{ opacity }, { opacity: open ? 1 : 0 }]);
    el.dataset.moving = '';
    active.current = animation;
    setRetained(true);
    const finish = () => {
      if (active.current !== animation) return;
      active.current = undefined;
      // Releasing the closing clip here would paint a full-height frame before React commits.
      if (open) {
        delete el.dataset.moving;
        animation.cancel();
      }
      setRetained(open);
    };
    void animation.finished.then(finish, finish);
  }, [open, retained]);
  useLayoutEffect(
    () => () => {
      active.current?.cancel();
      fade.current?.cancel();
      active.current = undefined;
    },
    [],
  );
  const visible = open || retained;
  if (!visible && !persistent) return null;
  return (
    <div className="motion-fold" hidden={!visible} inert={!open} ref={root}>
      {persistent}
      {visible && (typeof children === 'function' ? children() : children)}
    </div>
  );
}
