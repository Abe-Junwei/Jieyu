import { createContext, useContext, type Ref } from 'react';
import { canMove, move } from '../hooks/ui/desktopMotion';
import { exitCopy } from '../hooks/ui/motionExit';
import { createPortal } from 'react-dom';
import { IconTipButton } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import type { JieyuIconName } from '../utils/jieyuIcon';

/** 壳层在当前主页项之后放置的空插槽 | Empty slot the shell places after the current primary rail item */
export const DesktopRailSubnavSlotContext = createContext<HTMLElement | null>(null);

// The route owns the live buttons. Only an inert visual can outlast the portal.
function foldSubnav(node: HTMLDivElement | null) {
  const slot = node?.parentElement;
  if (!node || !slot) return;
  const previous = slot.querySelector<HTMLElement>('[data-motion-exit]');
  const start = previous?.offsetHeight ?? 0;
  const opacity = previous ? getComputedStyle(previous).opacity : '0';
  previous?.remove();
  if (canMove()) {
    move(node, [{ height: start + 'px' }, { height: node.offsetHeight + 'px' }], 'normal');
    move(node, [{ opacity }, { opacity: 1 }]);
  }
  return () => {
    if (!canMove() || !node.offsetHeight) return;
    const copy = exitCopy(node);
    if (!copy) return;
    const height = node.offsetHeight;
    const alpha = getComputedStyle(node).opacity;
    slot.append(copy);
    const fold = move(copy, [{ height: height + 'px' }, { height: '0px' }], 'normal');
    if (!fold) return copy.remove();
    move(copy, [{ opacity: alpha }, { opacity: 0 }]);
    const finish = () => copy.remove();
    void fold.finished.then(finish, finish);
  };
}

export interface DesktopRailSubnavItem<Id extends string> {
  id: Id;
  label: string;
  icon: JieyuIconName;
  buttonRef?: Ref<HTMLButtonElement>;
  disabled?: boolean;
  disabledReason?: string | undefined;
}

export function DesktopRailSubnav<Id extends string>({
  label,
  items,
  current,
  onSelect,
}: {
  label: string;
  items: readonly DesktopRailSubnavItem<Id>[];
  current: Id | null;
  onSelect: (id: Id) => void;
}) {
  const slot = useContext(DesktopRailSubnavSlotContext);
  if (!slot) return null;
  return createPortal(
    <div ref={foldSubnav} className="desktop-rail-fold">
      <div className="desktop-rail-subnav" role="group" aria-label={label}>
        {items.map((item) => {
          const active = item.id === current;
          return (
            <IconTipButton
              key={item.id}
              ref={item.buttonRef}
              disabled={item.disabled}
              aria-description={item.disabled ? item.disabledReason : undefined}
              type="button"
              className="desktop-rail-subnav__item"
              label={item.label}
              aria-current={active ? 'page' : undefined}
              onClick={() => {
                if (!active) onSelect(item.id);
              }}
            >
              <JieyuIcon name={item.icon} aria-hidden />
            </IconTipButton>
          );
        })}
      </div>
    </div>,
    slot,
  );
}
