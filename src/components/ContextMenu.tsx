import { clearExit, dismissVisual } from '../hooks/ui/motionExit';
import { IconTipTrigger } from './ui/IconTip';
import { contextMenuViewport } from '../utils/contextMenuViewport';
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { CheckIcon } from './SvgIcons';

interface OpenSubmenu {
  path: number[];
  anchorEl: HTMLElement;
  left: number;
  top: number;
}

export interface ContextMenuItem {
  id?: string;
  label: string;
  icon?: ReactNode;
  content?: (close: () => void) => ReactNode;
  submenuClassName?: string;
  selectionState?: 'selected' | 'unselected' | 'mixed';
  multiSelect?: boolean;
  selectionVariant?: 'dot' | 'check';
  meta?: string;
  shortcut?: string;
  testId?: string;
  disabled?: boolean;
  disabledReason?: string | undefined;
  danger?: boolean;
  variant?: 'default' | 'category';
  separatorBefore?: boolean;
  keepOpen?: boolean;
  onClick?: () => void;
  children?: ContextMenuItem[];
  searchField?: {
    value: string;
    placeholder?: string;
    testId?: string;
    onChange: (nextValue: string) => void;
    onBlur?: (value: string) => void;
  };
}

interface ContextMenuProps {
  className?: string;
  testId?: string;
  appearance?: 'default' | 'desktop-transcription';
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
  anchorOrigin?: 'top-left' | 'bottom-left';
}

function focusSubmenuEntry(panel: HTMLDivElement | null | undefined) {
  panel?.querySelector<HTMLElement>('[data-menu-entry],button:not(:disabled)')?.focus();
}

export const ContextMenu = memo(function ContextMenu({
  className,
  testId,
  appearance = 'default',
  x,
  y,
  items,
  onClose,
  anchorOrigin = 'top-left',
}: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    clearExit('menu');
    const menu = ref.current;
    return menu ? () => dismissVisual(menu, 'menu') : undefined;
  }, []);
  const submenuRefs = useRef<Array<HTMLDivElement | null>>([]);
  const submenuToFocus = useRef<number | null>(null);
  const keyboardNav = useRef(false);
  useEffect(() => {
    const previous = document.activeElement;
    const menu = ref.current;
    const panels = submenuRefs.current;
    menu?.querySelector<HTMLElement>('input, button:not(:disabled)')?.focus();
    return () => {
      const active = document.activeElement;
      if (
        previous instanceof HTMLElement &&
        previous.isConnected &&
        (active === document.body ||
          menu?.contains(active) ||
          panels.some((panel) => panel?.contains(active)))
      )
        previous.focus();
    };
  }, [x, y]);
  const [position, setPosition] = useState(() => ({ left: x, top: y }));
  const [submenus, setSubmenus] = useState<OpenSubmenu[]>([]);
  /** 主菜单定位 `useLayoutEffect` 依赖此 tick；勿再用于子菜单「测宽后二次 setSubmenus」循环（曾触发 #185） */
  const [layoutTick, setLayoutTick] = useState(0);

  const requestLayoutRecalc = () => {
    setLayoutTick((prev) => prev + 1);
  };

  const getItemAtPath = useCallback(
    (path: number[]): ContextMenuItem | undefined => {
      let currentItems = items;
      let currentItem: ContextMenuItem | undefined;
      for (const index of path) {
        currentItem = currentItems[index];
        if (!currentItem) return undefined;
        currentItems = currentItem.children ?? [];
      }
      return currentItem;
    },
    [items],
  );

  const getChildrenAtPath = useCallback(
    (path: number[]): ContextMenuItem[] => {
      return getItemAtPath(path)?.children ?? [];
    },
    [getItemAtPath],
  );

  useEffect(() => {
    setSubmenus([]);
  }, [x, y]);

  useEffect(() => {
    setSubmenus((prev) => {
      const next = prev.filter((submenu) => getChildrenAtPath(submenu.path).length > 0);
      return next.length === prev.length ? prev : next;
    });
    // 不在此 effect 无条件 `requestLayoutRecalc`：会和 `items` / `getChildrenAtPath` 抖动叠加成连环 setState。
  }, [getChildrenAtPath]);

  useEffect(() => {
    const handleWindowChange = () => {
      requestLayoutRecalc();
    };
    window.addEventListener('resize', handleWindowChange);
    return () => {
      window.removeEventListener('resize', handleWindowChange);
    };
  }, []);

  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu) {
      setPosition({ left: x, top: y });
      return;
    }

    setPosition(
      contextMenuViewport({
        x,
        y,
        width: menu.offsetWidth || 180,
        height: menu.offsetHeight || 120,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        anchorOrigin,
      }),
    );
  }, [anchorOrigin, x, y, items.length, layoutTick]);

  const computeSubmenuPosition = useCallback(
    (anchorEl: HTMLElement, panel: HTMLDivElement | null) => {
      const margin = 8;
      const gap = 4;
      const targetRect = anchorEl.getBoundingClientRect();
      const shellRect =
        appearance === 'desktop-transcription'
          ? (anchorEl.closest('[role="menu"]')?.getBoundingClientRect() ?? targetRect)
          : targetRect;
      const fallbackWidth = appearance === 'desktop-transcription' ? 264 : 180;
      const fallbackHeight = 120;
      const measuredWidth = panel?.offsetWidth || fallbackWidth;
      const measuredHeight = panel?.offsetHeight || fallbackHeight;

      const preferLeft = shellRect.right + gap;
      const maxLeft = window.innerWidth - measuredWidth - margin;
      const minLeft = margin;
      let left = Math.min(Math.max(minLeft, preferLeft), Math.max(minLeft, maxLeft));
      if (preferLeft > maxLeft) {
        left = Math.max(minLeft, shellRect.left - measuredWidth - gap);
      }

      const preferTop = targetRect.top;
      const maxTop = window.innerHeight - measuredHeight - margin;
      const top = Math.min(Math.max(margin, preferTop), Math.max(margin, maxTop));

      return { left: Math.round(left), top: Math.round(top) };
    },
    [appearance],
  );
  const submenuPathKey = submenus.map((submenu) => submenu.path.join('.')).join('/');
  useLayoutEffect(() => {
    setSubmenus((current) => {
      let changed = false;
      const next = current.map((submenu, index) => {
        const position = computeSubmenuPosition(
          submenu.anchorEl,
          submenuRefs.current[index] ?? null,
        );
        if (position.left === submenu.left && position.top === submenu.top) return submenu;
        changed = true;
        return { ...submenu, ...position };
      });
      return changed ? next : current;
    });
  }, [submenuPathKey, computeSubmenuPosition, layoutTick]);

  // Reposition only when the open path or window changes, never from items identity.

  const submenuCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelSubmenuClose = useCallback(() => {
    if (submenuCloseTimer.current === null) return;
    clearTimeout(submenuCloseTimer.current);
    submenuCloseTimer.current = null;
  }, []);
  useEffect(() => () => cancelSubmenuClose(), [cancelSubmenuClose]);

  const scheduleSubmenuClose = (depth: number) => {
    cancelSubmenuClose();
    submenuCloseTimer.current = setTimeout(() => {
      submenuCloseTimer.current = null;
      if (
        submenuRefs.current.some(
          (panel) =>
            panel?.querySelector('[data-menu-entry]') &&
            (panel.contains(document.activeElement) || panel.querySelector('[aria-busy="true"]')),
        )
      )
        return;
      setSubmenus((prev) => prev.slice(0, depth));
    }, 280);
  };

  const openSubmenuForItem = (itemPath: number[], target: HTMLElement, depth: number) => {
    cancelSubmenuClose();
    const children = getChildrenAtPath(itemPath);
    if (children.length === 0) {
      scheduleSubmenuClose(depth);
      return;
    }
    const position = computeSubmenuPosition(target, submenuRefs.current[depth] ?? null);

    setSubmenus((prev) => {
      const next = prev.slice(0, depth);
      next[depth] = {
        path: itemPath,
        anchorEl: target,
        ...position,
      };
      return next;
    });
  };

  const toggleSubmenuForItem = (itemPath: number[], target: HTMLElement, depth: number) => {
    if (getChildrenAtPath(itemPath).length === 0) return;
    const openedPath = submenus[depth]?.path;
    if (
      openedPath &&
      openedPath.length === itemPath.length &&
      openedPath.every((value, index) => value === itemPath[index])
    ) {
      setSubmenus((prev) => prev.slice(0, depth));
      return;
    }
    openSubmenuForItem(itemPath, target, depth);
  };

  useEffect(() => {
    const handler = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent && e.isComposing) return;
      if (
        [ref.current, ...submenuRefs.current].some((panel) =>
          panel?.querySelector('[data-menu-entry]'),
        ) &&
        document.querySelector('[role="dialog"][aria-modal="true"]')
      )
        return;
      if (e instanceof KeyboardEvent && e.key === 'Escape') {
        onClose();
        return;
      }
      if (e instanceof MouseEvent) {
        const targetNode = e.target as Node;
        const inMain = ref.current?.contains(targetNode) ?? false;
        const inSubmenu = submenuRefs.current.some((panel) => panel?.contains(targetNode) ?? false);
        if (!inMain && !inSubmenu) onClose();
      }
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('keydown', handler);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('keydown', handler);
    };
  }, [onClose]);

  const style: React.CSSProperties = {
    position: 'fixed',
    left: position.left,
    top: position.top,
    zIndex: 9999,
  };

  const renderMenuItems = (
    menuItems: ContextMenuItem[],
    depth: number,
    parentPath: number[] = [],
  ) =>
    menuItems.map((item, index) => {
      const itemPath = [...parentPath, index];
      if (item.content)
        return (
          <div key={item.id ?? index} role="none">
            {item.content(onClose)}
          </div>
        );
      if (item.searchField) {
        return (
          <div
            key={item.id ?? `${item.label}-${index}`}
            className={[
              'context-menu-search',
              item.separatorBefore ? 'context-menu-item-separator-before' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            role="none"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <label className="context-menu-search-label">
              <span className="context-menu-search-title">{item.label}</span>
              <input
                type="search"
                className="context-menu-search-input"
                value={item.searchField.value}
                placeholder={item.searchField.placeholder}
                {...(item.searchField.testId ? { 'data-testid': item.searchField.testId } : {})}
                onChange={(e) => item.searchField?.onChange(e.target.value)}
                onBlur={(e) => item.searchField?.onBlur?.(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Tab') onClose();
                  if (e.key === 'Escape') {
                    if (depth > 0) {
                      submenus[depth - 1]?.anchorEl.focus();
                      setSubmenus((current) => current.slice(0, depth - 1));
                    } else onClose();
                  }
                  e.stopPropagation();
                }}
              />
            </label>
          </div>
        );
      }

      const hover = (target: HTMLButtonElement) => {
        if (item.disabled || item.disabledReason) scheduleSubmenuClose(depth);
        else openSubmenuForItem(itemPath, target, depth);
      };
      return (
        <IconTipTrigger
          key={item.id ?? `${item.label}-${index}`}
          label={item.disabledReason ?? ''}
          suspended={!item.disabledReason}
        >
          <button
            className={[
              'context-menu-item',
              item.danger ? 'context-menu-danger' : '',
              item.variant === 'category' ? 'context-menu-item-category' : '',
              item.separatorBefore ? 'context-menu-item-separator-before' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            disabled={item.disabled && !item.disabledReason}
            aria-disabled={item.disabled || !!item.disabledReason || undefined}
            aria-description={item.disabledReason}
            aria-label={item.label}
            {...(item.testId !== undefined ? { 'data-testid': item.testId } : {})}
            role={
              item.multiSelect
                ? 'menuitemcheckbox'
                : item.selectionState
                  ? 'menuitemradio'
                  : 'menuitem'
            }
            aria-checked={
              item.selectionState === 'mixed'
                ? 'mixed'
                : item.selectionState
                  ? item.selectionState === 'selected'
                  : undefined
            }
            aria-haspopup={item.children && item.children.length > 0 ? 'menu' : undefined}
            aria-expanded={
              item.children && item.children.length > 0
                ? Boolean(
                    submenus[depth]?.path &&
                    submenus[depth]?.path.length === itemPath.length &&
                    submenus[depth]?.path.every(
                      (value, pathIndex) => value === itemPath[pathIndex],
                    ),
                  )
                : undefined
            }
            onMouseEnter={(e) => {
              if (!keyboardNav.current) hover(e.currentTarget);
            }}
            onMouseMove={(e) => {
              // Layout can synthesize an enter under a stationary pointer. Resume on the
              // first real move, even if it lands inside the same row.
              if (!keyboardNav.current || (!e.movementX && !e.movementY)) return;
              keyboardNav.current = false;
              hover(e.currentTarget);
            }}
            onClick={(e) => {
              if (item.disabled || item.disabledReason) return;
              if (item.children && item.children.length > 0) {
                toggleSubmenuForItem(itemPath, e.currentTarget, depth);
                return;
              }
              item.onClick?.();
              if (!item.keepOpen) {
                onClose();
              }
              requestLayoutRecalc();
            }}
            onMouseDown={(e) => {
              if (item.disabled || item.disabledReason) return;
              if (item.children && item.children.length > 0) {
                e.preventDefault();
                toggleSubmenuForItem(itemPath, e.currentTarget, depth);
              }
            }}
          >
            <span className="context-menu-item-main">
              {item.selectionState && !(appearance === 'desktop-transcription' && item.icon) ? (
                <span
                  className={[
                    'context-menu-item-selection',
                    item.selectionVariant === 'check'
                      ? 'context-menu-item-selection-check'
                      : 'context-menu-item-selection-dot',
                    item.selectionState !== 'unselected'
                      ? 'context-menu-item-selection-selected'
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  aria-hidden="true"
                >
                  {item.selectionState === 'mixed' ? (
                    <span>−</span>
                  ) : (
                    item.selectionVariant === 'check' && (
                      <CheckIcon className="context-menu-item-selection-check-icon" />
                    )
                  )}
                </span>
              ) : item.icon ? (
                <span className="context-menu-item-icon" aria-hidden="true">
                  {item.icon}
                </span>
              ) : null}
              <span>{item.label}</span>
            </span>
            <span className="context-menu-item-trailing">
              {item.meta ? <span className="context-menu-item-meta">{item.meta}</span> : null}
              {item.children && item.children.length > 0 ? (
                <span className="context-menu-caret" aria-hidden="true">
                  ›
                </span>
              ) : (
                item.shortcut && <span className="context-menu-shortcut">{item.shortcut}</span>
              )}
            </span>
          </button>
        </IconTipTrigger>
      );
    });

  const onMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>, depth: number) => {
    if ((event.target as HTMLElement).matches('input, textarea, select')) return;
    const panel = event.currentTarget;
    const entries = [
      ...panel.querySelectorAll<HTMLButtonElement>(':scope > button:not(:disabled)'),
    ];
    const index = entries.indexOf(document.activeElement as HTMLButtonElement);
    const key = event.key;
    keyboardNav.current = true;
    cancelSubmenuClose();
    if (key === 'Tab') {
      onClose();
      return;
    }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) {
      event.preventDefault();
      const next =
        key === 'Home'
          ? 0
          : key === 'End'
            ? entries.length - 1
            : (index + (key === 'ArrowUp' ? -1 : 1) + entries.length) % entries.length;
      entries[next]?.focus();
    } else if (key === 'ArrowRight') {
      event.preventDefault();
      const owner = document.activeElement;
      if (
        owner instanceof HTMLButtonElement &&
        owner.getAttribute('aria-haspopup') === 'menu' &&
        owner.getAttribute('aria-disabled') !== 'true'
      ) {
        if (owner.getAttribute('aria-expanded') === 'true') {
          focusSubmenuEntry(submenuRefs.current[depth]);
        } else {
          submenuToFocus.current = depth;
          owner.click();
        }
      }
    } else if (key === 'ArrowLeft' || key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (depth > 0) {
        submenus[depth - 1]?.anchorEl.focus();
        setSubmenus((current) => current.slice(0, depth - 1));
      } else onClose();
    }
  };

  const node = (
    <>
      <div
        ref={ref}
        data-above={position.top < y}
        className={[
          'context-menu',
          appearance === 'desktop-transcription' && 'desktop-tx-context-menu',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        data-testid={testId}
        {...(style !== undefined ? { style } : {})}
        role="menu"
        onMouseEnter={cancelSubmenuClose}
        onMouseLeave={() => scheduleSubmenuClose(0)}
        onScroll={requestLayoutRecalc}
        onKeyDown={(event) => onMenuKeyDown(event, 0)}
      >
        {renderMenuItems(items, 0)}
      </div>

      {submenus.map((submenu, index) => {
        const submenuItems = getChildrenAtPath(submenu.path);
        const submenuOwner = getItemAtPath(submenu.path);
        if (submenuItems.length === 0) return null;
        return (
          <div
            data-left={submenu.left < position.left}
            key={`submenu-${submenu.path.join('-')}`}
            ref={(node) => {
              submenuRefs.current[index] = node;
              if (node && submenuToFocus.current === index) {
                submenuToFocus.current = null;
                focusSubmenuEntry(node);
              }
            }}
            className={[
              'context-menu',
              'context-menu-submenu',
              appearance === 'desktop-transcription' ? 'desktop-tx-context-menu' : '',
              submenuOwner?.submenuClassName ?? '',
            ]
              .filter(Boolean)
              .join(' ')}
            style={{
              position: 'fixed',
              left: submenu.left,
              top: submenu.top,
              zIndex: 10000 + index,
            }}
            role="menu"
            onMouseEnter={cancelSubmenuClose}
            onMouseLeave={() => scheduleSubmenuClose(index)}
            onMouseDown={(event) => event.stopPropagation()}
            onScroll={requestLayoutRecalc}
            onKeyDown={(event) => onMenuKeyDown(event, index + 1)}
          >
            {renderMenuItems(submenuItems, index + 1, submenu.path)}
          </div>
        );
      })}
    </>
  );

  if (typeof document === 'undefined' || !document.body) {
    return node;
  }

  return createPortal(node, document.body);
});
