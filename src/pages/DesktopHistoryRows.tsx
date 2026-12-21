import { useLayoutEffect, useRef } from 'react';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { PanelButton } from '../components/ui/PanelButton';
import type { useDesktopHistoryJump } from '../hooks/desktop/useDesktopHistoryJump';
import type { Summary } from '../hooks/desktop/useDesktopHistorySummary';
import { t, tf, useLocale } from '../i18n';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { historyRowLabel } from './desktopHistoryRow';

export function DesktopHistoryRows({
  book,
  jump,
  usable,
  pending,
  preview,
}: {
  book: Summary;
  jump: ReturnType<typeof useDesktopHistoryJump>;
  usable: boolean;
  pending: boolean;
  preview: (steps: number) => void;
}) {
  const locale = useLocale();
  // Only the presentation is newest-first. Plans use the original writer order.
  const rows = [null, ...book.rows].reverse();
  const current = rows.findIndex((row) => (row?.frameId ?? null) === book.current);
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = list.current;
    if (!root || !usable) return;
    // Keep only dimensions when an alias, material or detail must disappear. Keyed rows
    // retain their height across jumps. A new scope remounts the list.
    const buttons = Array.from(root.querySelectorAll('button'));
    // Exclude the opening transform. Round up before the first paint so a later
    // CSS pixel round-trip cannot shave a fraction off each translated line.
    const sizes = buttons.map((button) => Math.ceil(parseFloat(getComputedStyle(button).height)));
    buttons.forEach((button, i) => {
      if (sizes[i]) button.style.minBlockSize = sizes[i] + 'px';
    });
    // A later permission grant can reveal a longer name. Keep the measured
    // viewport and scroll any extra lines instead of moving the panel controls.
    if (!root.style.maxBlockSize && root.scrollHeight)
      root.style.maxBlockSize = root.scrollHeight + 'px';
    const active = buttons[current];
    active?.focus({ preventScroll: true });
    active?.scrollIntoView?.({ block: 'nearest' });
  }, [book, current, usable]);

  const now = t(locale, 'app.history.current');
  const redo = t(locale, 'app.history.redoable');
  const last = t(locale, 'app.history.lastKnown');
  return (
    <div
      className="desktop-history-list"
      ref={list}
      inert={!usable}
      onKeyDown={(e) => {
        if (
          !usable ||
          e.nativeEvent.isComposing ||
          !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)
        )
          return;
        const buttons = Array.from(e.currentTarget.querySelectorAll('button'));
        const i = buttons.indexOf(e.target as HTMLButtonElement);
        if (i < 0) return;
        e.preventDefault();
        const target =
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? buttons.length - 1
              : i + (e.key === 'ArrowUp' ? -1 : 1);
        buttons[target]?.focus();
      }}
    >
      {rows.map((row, i) => {
        const active = i === current,
          future = i < current;
        const { title, detail } = historyRowLabel(locale, row, pending);
        return (
          <PanelButton
            variant="choice"
            key={row?.frameId ?? 'initial'}
            aria-current={active && !pending ? 'step' : undefined}
            data-position={active ? 'active' : future ? 'future' : undefined}
            data-reserve-detail={row?.kind === 'participant' && !detail ? true : undefined}
            className="desktop-history-row"
            tabIndex={active ? 0 : -1}
            onFocus={() => preview(current - i)}
            onBlur={() => preview(0)}
            onPointerEnter={() => preview(current - i)}
            onPointerLeave={() => {
              const focused = list.current?.querySelector('button:focus');
              const index =
                focused && list.current
                  ? Array.from(list.current.querySelectorAll('button')).indexOf(
                      focused as HTMLButtonElement,
                    )
                  : -1;
              preview(index < 0 ? 0 : current - index);
            }}
            onClick={() =>
              usable &&
              jump.choose(row ? { kind: 'after', frameId: row.frameId } : { kind: 'initial' })
            }
          >
            <JieyuIcon
              name={active ? 'Check' : future ? 'Redo2' : 'Undo2'}
              aria-hidden
              className={JIEYU_ICON_INLINE}
            />
            <span className="desktop-history-label">{title}</span>
            {detail && <span className="desktop-history-detail">{detail}</span>}
            {row && row.scopeIds.length > 1 && (
              <small className="desktop-history-shared">
                {tf(locale, 'app.history.shared', { count: row.scopeIds.length })}
              </small>
            )}
            <small className="desktop-history-position">
              <span
                aria-hidden="true"
                className="desktop-history-measure"
                data-current={now}
                data-redo={redo}
              >
                <span data-last={last} />
              </span>
              <span>{active ? (pending ? last : now) : future && !pending ? redo : ''}</span>
            </small>
          </PanelButton>
        );
      })}
    </div>
  );
}
