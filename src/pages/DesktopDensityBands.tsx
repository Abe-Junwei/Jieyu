import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { tf, useLocale } from '../i18n';
import { formatPlaybackTime, type DesktopPlaybackUnit } from './desktopPlaybackPreferences';
import { densityBins, nearby, type DensityBand } from './desktopDensity';
import type { TimeWindow } from './desktopTimeWindow';
import '../styles/pages/desktop-density.css';

type Band = DensityBand<DesktopPlaybackUnit>;
export interface DensityActions {
  atMaxZoom?: boolean;
  seek: (seconds: number) => void;
  zoom: (start: number, end: number) => void;
  choose: (layer: string, id: string) => void;
  leave: (then: () => void) => void;
}
interface Location {
  x: number;
  y: number;
  time: number;
  start: number;
  expanded: boolean;
  trigger: HTMLElement;
}

function bars(band: Band, scale: number, start: number, end: number) {
  const first = Math.floor(start / 4);
  const bins = densityBins(band.items, scale, first, Math.ceil(end / 4) - first);
  const stops: string[] = [];
  bins.forEach((count, i) => {
    const x = (first + i) * 4 - start;
    const opacity = Math.min(95, 20 + 15 * Math.log2(count));
    if (count)
      stops.push(
        'color-mix(in srgb,currentColor ' +
          opacity +
          '%, transparent) ' +
          x +
          'px ' +
          (x + 3) +
          'px',
      );
    stops.push('transparent ' + (count ? x + 3 : x) + 'px ' + (x + 4) + 'px');
  });
  return 'linear-gradient(to right,' + stops.join(',') + ')';
}
export function DesktopDensityBands({
  bands,
  scale,
  range,
  layer,
  actions,
  selected,
  waveOffset,
}: {
  bands: Band[];
  scale: number;
  range: TimeWindow | undefined;
  layer: string;
  actions: DensityActions | undefined;
  selected: string | null | undefined;
  waveOffset?: number;
}) {
  const locale = useLocale();
  const [at, setAt] = useState<Location>();
  const pop = useRef<HTMLDivElement>(null);
  const band = bands.find((b) => b.start === at?.start);
  const stillVisible = !!band;
  useLayoutEffect(() => {
    if (!at) return;
    if (!stillVisible || !at.trigger.isConnected) {
      setAt(undefined);
      return;
    }
    const root = pop.current;
    if (!root) return;
    const box = root.getBoundingClientRect();
    root.style.left =
      Math.max(8, Math.min(window.innerWidth - box.width - 8, at.x - box.width / 2)) + 'px';
    root.style.top =
      Math.max(
        8,
        at.y > box.height + 8
          ? at.y - box.height - 6
          : Math.min(window.innerHeight - box.height - 8, at.y + 12),
      ) + 'px';
    const outside = (e: Event) => {
      if (e.target instanceof Node && !root.contains(e.target) && e.target !== at.trigger)
        setAt(undefined);
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    document.addEventListener('scroll', outside, true);
    if (at.expanded) {
      const nearest = root.querySelector<HTMLElement>('[data-nearest]');
      nearest?.focus({ preventScroll: true });
      if (nearest) root.scrollTop = nearest.offsetTop - root.clientHeight / 2;
    } else root.querySelector('button')?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
      document.removeEventListener('scroll', outside, true);
    };
  }, [at, stillVisible]);
  if (!actions || !range || !bands.length) return null;
  function activate(e: MouseEvent<HTMLElement>, b: Band, left: number) {
    const trigger = e.currentTarget,
      box = trigger.getBoundingClientRect();
    const x = e.detail ? e.clientX : box.left + box.width / 2;
    const time = Math.max(b.start, Math.min(b.end, (left + x - box.left) / scale));
    const candidates = nearby(b, time, scale);
    const same =
      candidates.length > 1 &&
      candidates.every(
        (c) => c.startTime === candidates[0]!.startTime && c.endTime === candidates[0]!.endTime,
      );
    const twice = e.detail > 1;
    actions?.leave(() => {
      if (!trigger.isConnected) return;
      if (twice && !same && !actions.atMaxZoom) {
        setAt(undefined);
        const nearest = candidates.reduce(
          (prev, u) =>
            Math.abs((u.startTime + u.endTime) / 2 - time) <
            Math.abs((prev.startTime + prev.endTime) / 2 - time)
              ? u
              : prev,
          candidates[0]!,
        );
        if (nearest) actions.zoom(nearest.startTime, nearest.endTime);
        return;
      }
      actions.seek(time);
      setAt({ x, y: box.top, time, start: b.start, expanded: twice, trigger });
    });
  }
  const candidates = band && at ? nearby(band, at.time, scale) : [];
  const nearest =
    at && candidates.length
      ? candidates.reduce((prev, u) =>
          Math.abs((u.startTime + u.endTime) / 2 - at.time) <
          Math.abs((prev.startTime + prev.endTime) / 2 - at.time)
            ? u
            : prev,
        )
      : null;
  const title = (b: Band) =>
    tf(locale, 'app.desktopTranscription.denseRange', {
      start: formatPlaybackTime(b.start),
      end: formatPlaybackTime(b.end),
      count: b.items.length,
    });
  return (
    <>
      <DensityTrack
        bands={bands}
        scale={scale}
        range={range}
        selected={selected}
        waveOffset={waveOffset}
        controls={{
          title,
          legend: tf(locale, 'app.desktopTranscription.denseLegend', {}),
          band,
          activate,
        }}
      />
      {at &&
        band &&
        candidates.length > 0 &&
        createPortal(
          <div
            ref={pop}
            className="desktop-popover desktop-tx-density-popover"
            data-allow-native-scroll="true"
            role="group"
            aria-label={title(band)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape') {
                e.preventDefault();
                at.trigger.focus({ preventScroll: true });
                setAt(undefined);
              }
              if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault();
                if (!at.expanded) {
                  setAt({ ...at, expanded: true });
                  return;
                }
                const buttons = Array.from(
                  e.currentTarget.querySelectorAll<HTMLButtonElement>('[data-candidate]'),
                );
                const index = buttons.indexOf(e.target as HTMLButtonElement);
                buttons[
                  Math.max(0, Math.min(buttons.length - 1, index + (e.key === 'ArrowUp' ? -1 : 1)))
                ]?.focus();
              }
            }}
          >
            <button
              type="button"
              aria-expanded={at.expanded}
              onClick={() => setAt({ ...at, expanded: !at.expanded })}
            >
              {tf(locale, 'app.desktopTranscription.denseRange', {
                start: formatPlaybackTime(candidates[0]!.startTime),
                end: formatPlaybackTime(Math.max(...candidates.map((u) => u.endTime))),
                count: candidates.length,
              })}
              <span aria-hidden="true">{at.expanded ? '▴' : '▾'}</span>
            </button>
            {at.expanded &&
              candidates.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  data-candidate=""
                  data-nearest={nearest === u || undefined}
                  onClick={() => {
                    setAt(undefined);
                    actions.choose(layer, u.id);
                  }}
                >
                  <b>{band.positions.get(u.id)}</b>
                  <time>{formatPlaybackTime(u.startTime)}</time>
                  <span dir="auto">{u.text}</span>
                </button>
              ))}
          </div>,
          document.body,
        )}
    </>
  );
}

export function DensityTrack({
  bands,
  scale,
  range,
  selected,
  waveOffset,
  controls,
}: {
  bands: Band[];
  scale: number;
  range: TimeWindow;
  selected?: string | null | undefined;
  waveOffset?: number | undefined;
  controls?: {
    title: (band: Band) => string;
    legend: string;
    band: Band | undefined;
    activate: (event: MouseEvent<HTMLElement>, band: Band, left: number) => void;
  };
}) {
  const wave = waveOffset !== undefined;
  const Strip = controls ? 'button' : 'span';
  return (
    <>
      {' '}
      {bands.map((b) => {
        const left = Math.max(range.start, b.start) * scale,
          right = Math.min(range.end, b.end) * scale;
        if (right <= left) return null;
        const current = selected ? b.items.find((u) => u.id === selected) : null;
        return (
          <Strip
            key={b.start}
            className="desktop-tx-density"
            {...(controls
              ? {
                  type: 'button' as const,
                  tabIndex: -1,
                  'aria-label': controls.title(b),
                  title: controls.title(b) + '\n' + controls.legend,
                  'aria-expanded': b === controls.band,
                  onPointerDown: (e: MouseEvent<HTMLElement>) => e.stopPropagation(),
                  onClick: (e: MouseEvent<HTMLElement>) => {
                    e.stopPropagation();
                    controls.activate(e, b, left);
                  },
                  onDoubleClick: (e: MouseEvent<HTMLElement>) => e.stopPropagation(),
                }
              : { 'aria-hidden': true, 'data-overview-preview': '' })}
            data-wave={wave || undefined}
            style={{
              left: left - (waveOffset ?? 0),
              width: Math.max(1, right - left),
              backgroundImage: wave ? undefined : bars(b, scale, left, right),
            }}
          >
            {current && (
              <span
                style={{
                  left: current.startTime * scale - left,
                  width: Math.max(2, (current.endTime - current.startTime) * scale),
                }}
              />
            )}
          </Strip>
        );
      })}
    </>
  );
}
