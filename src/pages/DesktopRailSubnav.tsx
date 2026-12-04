import { createContext, useContext } from 'react';
import { createPortal } from 'react-dom';
import { IconTipButton } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import type { JieyuIconName } from '../utils/jieyuIcon';

/** 壳层在当前主页项之后放置的空插槽 | Empty slot the shell places after the current primary rail item */
export const DesktopRailSubnavSlotContext = createContext<HTMLElement | null>(null);

export interface DesktopRailSubnavItem<Id extends string> {
  id: Id;
  label: string;
  icon: JieyuIconName;
}

export function DesktopRailSubnav<Id extends string>({
  label,
  items,
  current,
  onSelect,
}: {
  label: string;
  items: readonly DesktopRailSubnavItem<Id>[];
  current: Id;
  onSelect: (id: Id) => void;
}) {
  const slot = useContext(DesktopRailSubnavSlotContext);
  if (!slot) return null;
  return createPortal(
    <div className="desktop-rail-subnav" role="group" aria-label={label}>
      {items.map((item) => {
        const active = item.id === current;
        return (
          <IconTipButton
            key={item.id}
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
    </div>,
    slot,
  );
}
