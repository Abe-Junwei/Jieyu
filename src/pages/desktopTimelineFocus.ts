import { t, tf } from '../i18n';
import { formatPlaybackTime } from './desktopPlaybackPreferences';
import type { TimelineTarget } from './desktopTimelineNavigation';
import type { DesktopTranscriptionLaneProps } from './desktopTranscriptionLaneProps';

export function timelineDescription(
  props: DesktopTranscriptionLaneProps,
  card: TimelineTarget,
  selected: boolean,
) {
  const { locale, selectedUnitIds } = props;
  const names = props.layers?.find((l) => l.id === card.layerId)?.name;
  const name = names?.[locale] ?? names?.[locale.split('-')[0]!] ?? Object.values(names ?? {})[0];
  const { unit } = card;
  const count =
    selected && !card.point
      ? tf(locale, 'msg.batchOp.selectedCount', { count: selectedUnitIds.length })
      : null;
  const time =
    unit.timed === false
      ? t(locale, 'app.desktopTranscription.untimedLabel')
      : formatPlaybackTime(unit.startTime);
  const position = card.point
    ? t(locale, 'app.desktopTranscription.contextLayerPoint')
    : tf(locale, 'app.desktopTranscription.segmentPlace', {
        index: card.position ?? 1,
        total: card.total ?? 1,
      });
  return [name, position, time, count].filter(Boolean).join(' · ');
}
// Prefer the dialog opener, including the focused endpoint of a range.
export function restoreTimelineOpener(
  root: HTMLElement | null | undefined,
  layerId: string | null,
  unitId: string,
) {
  if (!root || !layerId) return;
  const active = document.activeElement;
  if (active !== document.body && active !== root.closest('main')) return;
  timelineElement(root, { layerId, unitId })?.focus({ focusVisible: true });
}

export function timelineElement(
  root: HTMLElement | null | undefined,
  card: Pick<TimelineTarget, 'layerId' | 'unitId' | 'point' | 'pending'>,
) {
  const layer = CSS.escape(card.layerId),
    id = CSS.escape(card.unitId);
  const selector = card.pending
    ? `.desktop-tx-alignment-list[data-layer-id="${layer}"] li[data-unit-id="${id}"] .desktop-tx-alignment-row .desktop-tx-alignment-content`
    : `.desktop-tx-lane[data-layer-id="${layer}"] ` +
      (card.point
        ? `[data-point-id="${id}"] .desktop-tx-pin__mark`
        : `.timeline-annotation[data-unit-id="${id}"]`);
  return root?.querySelector<HTMLElement>(selector);
}
export function revealTimelineTarget(
  props: DesktopTranscriptionLaneProps,
  el: HTMLElement,
  card: TimelineTarget,
) {
  if (card.pending) {
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return;
  }
  const root = props.tierRootRef?.current,
    body = el.closest<HTMLElement>('.desktop-tx-lane__body');
  if (!root || !body) return;
  const viewport = root.getBoundingClientRect(),
    bounds = body.getBoundingClientRect(),
    box = el.getBoundingClientRect();
  if (box.top < viewport.top + 4) root.scrollTop += box.top - viewport.top - 4;
  else if (box.bottom > viewport.bottom - 4) root.scrollTop += box.bottom - viewport.bottom + 4;
  if (box.left < bounds.left || box.right > bounds.right) {
    if (!props.hasAudio) {
      body.scrollLeft += box.left - bounds.left;
      return;
    }
    const span = bounds.width / props.zoomPxPerSec;
    props.revealTime?.(
      Math.min((card.unit.startTime + card.unit.endTime) / 2, card.unit.startTime + span * 0.4),
    );
  }
}
