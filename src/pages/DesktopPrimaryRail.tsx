import { useLayoutEffect, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { IconTipTrigger } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { JIEYU_ICON_NAV } from '../utils/jieyuIcon';
import { t, type Locale } from '../i18n';
import { resolveDesktopNavTo, type DesktopNavItem } from './desktopShellNav';

export function DesktopPrimaryRail({
  items,
  path,
  locale,
  setSlot,
}: {
  items: DesktopNavItem[];
  path: string;
  locale: Locale;
  setSlot: (slot: HTMLDivElement | null) => void;
}) {
  const nav = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const overflow = useRef<HTMLDivElement>(null);
  const restore = useRef<string | undefined>(undefined);
  const transferFocus = useRef(false);
  const [compact, setCompact] = useState(false);
  const [open, setOpen] = useState(false);
  const current = (item: DesktopNavItem) =>
    path === item.to || (item.to !== '/' && path.startsWith(item.to + '/'));
  const extra = items.slice(3);
  const active = extra.find(current);
  const more = t(locale, 'app.projectInfo.more');

  useLayoutEffect(() => {
    const host = nav.current;
    const rail = host?.parentElement;
    if (!host || !rail) return;
    // The content box excludes the rail grid track and the current pane padding.
    const main = rail.parentElement?.querySelector<HTMLElement>(':scope > .app-main');
    if (!main || typeof ResizeObserver === 'undefined') return;
    let availableWidth = 0;
    const observer = new ResizeObserver((entries) => {
      const content = entries.find((entry) => entry.target === main);
      if (content) availableWidth = content.contentRect.width;
      if (availableWidth <= 0) return;
      const size = host.querySelector('a')?.offsetHeight ?? 0;
      const subnav = host.querySelector<HTMLElement>('.desktop-rail-fold')?.offsetHeight ?? 0;
      const needed =
        size * items.length +
        8 * (items.length - 1) +
        subnav +
        (rail.querySelector<HTMLElement>('.app-left-rail-pane-toggle')?.offsetHeight ?? 0) +
        16 +
        (rail.querySelector<HTMLElement>('.app-left-rail-footer')?.offsetHeight ?? 0);
      const next = availableWidth <= 900 || (rail.clientHeight > 0 && needed > rail.clientHeight);
      if (next === compact) return;
      const target = document.activeElement;
      if (target === trigger.current || overflow.current?.contains(target)) {
        transferFocus.current = true;
        if (target instanceof HTMLAnchorElement) restore.current = target.dataset.railLink;
      }
      setOpen(false);
      setCompact(next);
    });
    observer.observe(main);
    observer.observe(rail);
    observer.observe(host);
    const footer = rail.querySelector('.app-left-rail-footer');
    if (footer) observer.observe(footer);
    return () => observer.disconnect();
  }, [compact, items.length]);

  useLayoutEffect(() => {
    if (!open && !transferFocus.current) return;
    transferFocus.current = false;
    if (compact && !open) trigger.current?.focus();
    else {
      const links = Array.from(overflow.current?.querySelectorAll('a') ?? []);
      (
        links.find((link) => link.dataset.railLink === restore.current) ??
        links.find((link) => link.hasAttribute('aria-current')) ??
        links[0]
      )?.focus();
    }
  }, [compact, open]);

  useLayoutEffect(() => {
    if (!open) return;
    const dismiss = (event: Event) => {
      const node = event.target as Node;
      if (!overflow.current?.contains(node) && !trigger.current?.contains(node)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [open]);

  function link(item: DesktopNavItem, inPopup = false) {
    const anchor = (
      <NavLink
        to={resolveDesktopNavTo(item.to)}
        end={item.to === '/'}
        className={({ isActive }) =>
          inPopup
            ? 'desktop-rail-more-link'
            : isActive
              ? 'left-rail-btn left-rail-btn-active'
              : 'left-rail-btn'
        }
        data-rail-link={item.to}
        aria-label={item.label}
        onClick={() => {
          if (inPopup) {
            restore.current = item.to;
            setOpen(false);
            trigger.current?.focus();
          }
        }}
      >
        <JieyuIcon name={item.icon} aria-hidden className={JIEYU_ICON_NAV} />
        <span>{item.label}</span>
      </NavLink>
    );
    return (
      <div key={item.to} className="desktop-rail-subnav-host">
        {inPopup ? (
          anchor
        ) : (
          <IconTipTrigger label={item.label} corner>
            {anchor}
          </IconTipTrigger>
        )}
        {!inPopup && <div data-route={item.to} ref={current(item) ? setSlot : undefined} />}
      </div>
    );
  }
  return (
    <nav
      ref={nav}
      className="app-left-rail-group app-left-rail-primary"
      aria-label={t(locale, 'app.navGroup.core')}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.stopPropagation();
          event.preventDefault();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      {items.slice(0, 3).map((item) => link(item))}
      {compact && (
        <div className="desktop-rail-subnav-host">
          <IconTipTrigger label={active ? more + ' · ' + active.label : more} corner>
            <button
              ref={trigger}
              type="button"
              className={active ? 'left-rail-btn left-rail-btn-active' : 'left-rail-btn'}
              aria-expanded={open}
              aria-controls="desktop-rail-extra"
              aria-label={active ? more + ' · ' + active.label : more}
              onClick={() => setOpen(!open)}
            >
              <JieyuIcon
                name={active?.icon ?? 'EllipsisVertical'}
                aria-hidden
                className={JIEYU_ICON_NAV}
              />
            </button>
          </IconTipTrigger>
          {active && <div data-route={active.to} ref={setSlot} />}
        </div>
      )}
      <div
        id="desktop-rail-extra"
        ref={overflow}
        hidden={compact && !open}
        className={compact ? 'desktop-rail-more' : 'desktop-rail-extra'}
      >
        {extra.map((item) => link(item, compact))}
      </div>
    </nav>
  );
}
