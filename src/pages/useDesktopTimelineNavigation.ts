import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { edgeKeyAction } from '../desktop/edgeKeys';
import { playbackKeyAction } from '../desktop/playbackKeys';
import { midpoint, neighbor, timelineRows, type TimelineTarget } from './desktopTimelineNavigation';
import type { DesktopTranscriptionLaneProps } from './desktopTranscriptionLaneProps';
import type { LayerTreeRow } from './desktopTranscriptionLayerTree';
import type { LayerCardRef } from './DesktopTranscriptionLayerRows';
import type { TimelineAnnotationItemProps } from '../components/TimelineAnnotationItem';
import { textKey } from './desktopTranscriptionTextKey';

export type TimelineNavigation = (
  layerId: string,
  unitId: string,
) => TimelineAnnotationItemProps['navigation'];

export function useDesktopTimelineNavigation(
  props: DesktopTranscriptionLaneProps,
  tree: readonly LayerTreeRow[],
  state: {
    focus: LayerCardRef | null;
    editing: LayerCardRef | null;
    edge: boolean;
    clearEdge: () => void;
    select: (card: TimelineTarget) => void;
    openEdit: (card: LayerCardRef, text: string, current: () => boolean) => void;
    stop: () => void;
  },
): TimelineNavigation {
  const [qing, setQing] = useState(() => document.documentElement.dataset.appearance === 'qing');
  useLayoutEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => setQing(root.dataset.appearance === 'qing'));
    observer.observe(root, { attributes: true, attributeFilter: ['data-appearance'] });
    return () => observer.disconnect();
  }, []);
  const enabled = qing && props.hasAudio && !props.paired;
  const { layers, units, layerId, duration } = props;
  const { rows, lookup } = useMemo(() => {
    const rows = enabled ? timelineRows(tree, { layers, units, layerId, duration }) : [];
    const lookup = new Map(
      rows.flatMap((row) => row.map((card) => [textKey(card.layerId, card.unitId), card] as const)),
    );
    return { rows, lookup };
  }, [tree, enabled, layers, units, layerId, duration]);
  const selected = props.selectedUnitId;
  const current = selected
    ? (lookup.get(textKey(state.focus?.layerId ?? layerId ?? '', selected)) ??
      rows
        .find((row) => row.some((c) => c.unitId === selected))
        ?.find((c) => c.unitId === selected))
    : undefined;
  const entry = current ?? rows.find((row) => row[0]?.layerId === layerId)?.[0] ?? rows[0]?.[0];
  const anchor = useRef<number | null>(null);
  const moving = useRef(false);
  // A trip away and back must not reactivate an earlier asynchronous F2 request.
  const editRequest = useRef(0);
  const returning = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (state.editing || !returning.current) return;
    const el = returning.current;
    returning.current = null;
    if (
      enabled &&
      el.isConnected &&
      (document.activeElement === document.body || el.contains(document.activeElement))
    )
      el.focus({ preventScroll: true, focusVisible: true });
  }, [state.editing, enabled]);

  function reveal(el: HTMLElement, card: TimelineTarget) {
    const root = props.tierRootRef?.current;
    const body = el.closest('.desktop-tx-lane__body');
    if (!root || !body) return;
    const viewport = root.getBoundingClientRect(),
      bounds = body.getBoundingClientRect(),
      box = el.getBoundingClientRect();
    if (box.top < viewport.top + 4) root.scrollTop += box.top - viewport.top - 4;
    else if (box.bottom > viewport.bottom - 4) root.scrollTop += box.bottom - viewport.bottom + 4;
    if (box.left < bounds.left || box.right > bounds.right) {
      // For a segment wider than the viewport, keep the start and its text visible.
      const span = bounds.width / props.zoomPxPerSec;
      props.revealTime?.(Math.min(midpoint(card), card.unit.startTime + span * 0.4));
    }
  }

  function move(card: TimelineTarget, vertical: boolean) {
    const root = props.tierRootRef?.current;
    const el = root?.querySelector<HTMLElement>(
      `.desktop-tx-lane[data-layer-id="${CSS.escape(card.layerId)}"] .timeline-annotation[data-unit-id="${CSS.escape(card.unitId)}"]`,
    );
    if (!el) return;
    props.onLeave(() => {
      if (!el.isConnected || document.documentElement.dataset.appearance !== 'qing') return;
      if (!vertical) anchor.current = midpoint(card);
      state.select(card);
      moving.current = true;
      el.focus({ preventScroll: true, focusVisible: true });
      moving.current = false;
      reveal(el, card);
    });
  }

  function handle(e: KeyboardEvent<HTMLDivElement>, card: TimelineTarget) {
    if (e.nativeEvent.isComposing || e.keyCode === 229) {
      // Keep IME Escape away from the legacy editor handler without cancelling the IME.
      if (e.target instanceof HTMLElement && e.target.matches('.timeline-annotation-input'))
        e.stopPropagation();
      return;
    }
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const el = e.currentTarget;
    if (e.target !== el) {
      if (
        !(e.target instanceof HTMLElement) ||
        !e.target.matches('.timeline-annotation-input') ||
        !state.editing ||
        e.shiftKey
      )
        return;
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      const exit = () => {
        returning.current = el;
        state.stop();
      };
      if (e.key === 'Escape') {
        props.onEditBody(textKey(card.layerId, card.unitId), card.unit.text, card.unit.text);
        exit();
      } else props.onLeave(exit);
      return;
    }
    if (state.edge) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        state.clearEdge();
      } else if (e.key === 'Tab') state.clearEdge();
      return;
    }
    if (
      e.shiftKey ||
      !['Enter', 'F2', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(
        e.key,
      )
    )
      return;
    // Respect reassigned desktop actions. Nudges only own arrows with an active boundary.
    const action = edgeKeyAction(e.nativeEvent);
    if ((action && !action.startsWith('nudgeEdge')) || playbackKeyAction(e.nativeEvent)) return;
    if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault();
      e.stopPropagation();
      if (
        !e.repeat &&
        !props.bodyDisabled &&
        !card.unit.skipProcessing &&
        props.selectedUnitIds.length === 1 &&
        current === card
      ) {
        const request = ++editRequest.current;
        state.openEdit(
          card,
          card.unit.text,
          () =>
            editRequest.current === request &&
            el.isConnected &&
            document.activeElement === el &&
            document.documentElement.dataset.appearance === 'qing',
        );
      }
      return;
    }

    e.preventDefault();
    e.stopPropagation();
    const vertical = e.key === 'ArrowUp' || e.key === 'ArrowDown';
    const next = neighbor(rows, card, e.key, anchor.current ?? midpoint(card));
    if (next && next !== card) move(next, vertical);
  }

  return (layer, id) => {
    if (!enabled) return;
    const card = lookup.get(textKey(layer, id));
    if (!card) return;
    return {
      tabIndex: entry === card ? 0 : -1,
      onBlur: () => {
        editRequest.current++;
      },
      onFocus: (e) => {
        if (
          moving.current ||
          e.target !== e.currentTarget ||
          !e.currentTarget.matches(':focus-visible')
        )
          return;
        anchor.current = midpoint(card);
        if (current !== card || (!state.focus && card.layerId !== layerId)) move(card, false);
        else reveal(e.currentTarget, card);
      },
      onKeyDownCapture: (e) => handle(e, card),
    };
  };
}
