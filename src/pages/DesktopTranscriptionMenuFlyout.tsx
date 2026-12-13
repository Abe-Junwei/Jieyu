import { IconTipTrigger } from '../components/ui/IconTip';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';

export function MenuFlyout(props: {
  label: string;
  value?: string;
  panel?: boolean;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const flyoutRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = flyoutRef.current;
    if (node === null) return;
    const box = node.getBoundingClientRect();
    if (box.right > window.innerWidth - 8) node.classList.add('is-left');
    if (props.panel === true) return;
    const room = window.innerHeight - box.top - 8;
    if (box.height > room) node.style.maxHeight = `${Math.max(room, 32)}px`;
  }, [props.open, props.panel]);
  return (
    <div className="desktop-tx-layer-menu__sub">
      <button
        type="button"
        className="desktop-tx-layer-menu__sub-trigger"
        aria-expanded={props.open}
        aria-haspopup={props.panel === true ? 'true' : 'menu'}
        onClick={props.onToggle}
      >
        <span>{props.label}</span>
        {props.value === undefined ? null : (
          <span className="desktop-tx-layer-menu__sub-value">{props.value}</span>
        )}
        <span className="desktop-tx-layer-menu__sub-mark" aria-hidden>
          <JieyuIcon name="ChevronRight" className={JIEYU_ICON_INLINE} />
        </span>
      </button>
      {props.open ? (
        <div
          ref={flyoutRef}
          className={`desktop-action-menu desktop-tx-menu desktop-tx-layer-menu__flyout${props.panel === true ? ' is-panel' : ''}`}
          role={props.panel === true ? 'group' : 'menu'}
          aria-label={props.label}
        >
          {props.children}
        </div>
      ) : null}
    </div>
  );
}

function foldFontQuery(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s._-]+/g, '');
}

export function SideList(props: {
  label: string;
  valueLabel: string;
  open: boolean;
  disabled?: boolean;
  disabledReason?: string | undefined;
  options: { id: string; label: string; selected: boolean; extra?: string[] }[];
  search?: { label: string; placeholder: string; emptyLabel: string };
  onToggle: () => void;
  onPick: (id: string) => void;
}) {
  const flyoutRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  if (!props.open && query !== '') setQuery('');
  const needle = foldFontQuery(query);
  const options =
    props.search === undefined || needle.length === 0
      ? props.options
      : props.options.filter((option) =>
          [option.label, ...(option.extra ?? [])].some((part) =>
            foldFontQuery(part).includes(needle),
          ),
        );
  useLayoutEffect(() => {
    const node = flyoutRef.current;
    if (node === null) return;
    const box = node.getBoundingClientRect();
    if (box.right > window.innerWidth - 8) node.classList.add('is-left');
    const room = window.innerHeight - box.top - 8;
    if (box.height > room) node.style.maxHeight = `${Math.max(room, 32)}px`;
  }, [props.open, options.length]);
  return (
    <div className="desktop-tx-layer-menu__sub">
      <IconTipTrigger label={props.disabledReason ?? ''} suspended={!props.disabledReason}>
        <button
          type="button"
          className="desktop-tx-layer-menu__sub-trigger"
          aria-expanded={props.open}
          aria-haspopup="menu"
          aria-disabled={props.disabled || undefined}
          aria-description={props.disabledReason}
          onClick={() => {
            if (!props.disabled) props.onToggle();
          }}
        >
          <span>{props.label}</span>
          <span className="desktop-tx-layer-menu__sub-value">{props.valueLabel}</span>
          {props.open ? null : (
            <JieyuIcon name="ChevronRight" aria-hidden className={JIEYU_ICON_INLINE} />
          )}
        </button>
      </IconTipTrigger>
      {props.open ? (
        <div
          ref={flyoutRef}
          className="desktop-action-menu desktop-tx-menu desktop-tx-layer-menu__flyout"
          role="menu"
          aria-label={props.label}
        >
          {props.search === undefined ? null : (
            <input
              type="text"
              className="desktop-tx-layer-menu__search"
              aria-label={props.search.label}
              placeholder={props.search.placeholder}
              value={query}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setQuery(event.target.value)}
            />
          )}
          {props.search !== undefined && needle.length > 0 && options.length === 0 ? (
            <div className="desktop-tx-layer-menu__empty">{props.search.emptyLabel}</div>
          ) : null}
          {options.map((option) => (
            <button
              key={`${option.id}:${option.label}`}
              type="button"
              role="menuitemradio"
              aria-checked={option.selected}
              className={option.selected ? 'is-on' : undefined}
              onClick={() => props.onPick(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
