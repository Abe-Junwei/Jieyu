import { playingSentence, focusAudition } from './desktopTimelinePlayback';
import { useLayoutEffect, useMemo, useRef, type KeyboardEvent } from 'react';
import { timelineDescription, timelineElement, revealTimelineTarget } from './desktopTimelineFocus';
import { useDesktopTimelineRecovery } from './useDesktopTimelineRecovery';
import { timelinePage } from './desktopTimelinePaging';
import type { DesktopTextLayout } from './desktopTextDocumentLayout';
import { edgeKeyAction } from '../desktop/edgeKeys';
import { playbackKeyAction } from '../desktop/playbackKeys';
import { midpoint, neighbor, timelineRows, type TimelineTarget } from './desktopTimelineNavigation';
import type { DesktopTranscriptionLaneProps } from './desktopTranscriptionLaneProps';
import type { LayerTreeRow } from './desktopTranscriptionLayerTree';
import type { LayerCardRef } from './DesktopTranscriptionLayerRows';
import { textKey } from './desktopTranscriptionTextKey';
import type { TimelineNavigation } from './desktopTimelineNavigation';
export type { TimelineNavigation } from './desktopTimelineNavigation';
export function useDesktopTimelineNavigation(
  props: DesktopTranscriptionLaneProps,
  tree: readonly LayerTreeRow[],
  state: {
    textLayout: DesktopTextLayout | undefined;
    focus: LayerCardRef | null;
    editing: LayerCardRef | null;
    edge: boolean;
    clearEdge: () => void;
    select: (card: TimelineTarget, extend: boolean) => void;
    openEdit: (card: LayerCardRef, text: string, current: () => boolean) => void;
    stop: () => void;
  },
) {
  const enabled = !props.paired;
  const { projectUnits, layers, units, layerId, duration, hasAudio } = props;
  const includePoints =
    !!props.pointsApi && !props.sourceAlign?.gesture && !props.sourceAlign?.blockedReason;
  const { rows, lookup } = useMemo(() => {
    const placement = { projectUnits, layers, units, layerId, duration, hasAudio, includePoints };
    const rows = enabled ? timelineRows(tree, placement) : [];
    const lookup = new Map(
      rows.flatMap((row) => row.map((card) => [textKey(card.layerId, card.unitId), card] as const)),
    );
    return { rows, lookup };
  }, [tree, enabled, projectUnits, layers, units, layerId, duration, hasAudio, includePoints]);
  const lead = useRef<string | null>(null);
  const selected =
    props.selectedUnitIds.length > 1 && lead.current && props.selectedUnitIds.includes(lead.current)
      ? lead.current
      : props.selectedUnitId;
  const point = props.pointsApi?.selected;
  const current = point
    ? lookup.get(textKey(point.layerId, point.pointId))
    : selected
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
  const returning = useRef<TimelineTarget | null>(null);
  const previousFocus = useRef<Element | null>(null);
  function focusTarget(card: TimelineTarget, el: HTMLElement, atPlayhead = false) {
    moving.current = true;
    el.focus({ preventScroll: true, focusVisible: true });
    moving.current = false;
    // Returning to a long sentence must not center its midpoint or suspend follow again.
    if (atPlayhead)
      el.closest('.desktop-tx-lane')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    else revealTimelineTarget(props, el, card);
  }
  useLayoutEffect(() => {
    const target = returning.current;
    if (!target || state.editing || props.pointsApi?.editingId) return;
    returning.current = null;
    const origin = previousFocus.current;
    previousFocus.current = null;
    const stale = entry?.layerId !== target.layerId || entry.unitId !== target.unitId;
    if ((target.pending || props.timeWindow) && origin && stale) return;
    const el = timelineElement(props.tierRootRef?.current, target);
    if (
      el &&
      enabled &&
      (document.activeElement === origin ||
        document.activeElement === document.body ||
        el.contains(document.activeElement))
    )
      focusTarget(target, el);
  });
  function move(
    card: TimelineTarget,
    vertical: boolean,
    extend = false,
    intent: 'restore' | 'browse' | 'playhead' = 'restore',
  ) {
    const el = timelineElement(props.tierRootRef?.current, card);
    const windowed = !!props.timeWindow && !card.point;
    if (!el && !windowed && ((hasAudio && !card.pending) || intent === 'playhead')) return false;
    const source = document.activeElement;
    props.onLeave(() => {
      if (el && !el.isConnected) return;
      if (
        intent === 'playhead' &&
        document.activeElement !== source &&
        document.activeElement !== document.body
      )
        return;
      if (intent === 'browse') props.timelineKeys?.browse();
      if (!vertical) anchor.current = midpoint(card);
      lead.current = card.unitId;
      // A distant text card or pending row mounts after the logical selection moves.
      if (!el) {
        previousFocus.current = document.activeElement;
        returning.current = card;
      }
      state.select(card, extend);
      if (el) focusTarget(card, el, intent === 'playhead');
    });
    return true;
  }

  useLayoutEffect(() => {
    const receiver = props.timelineKeys?.receiver;
    if (!receiver || !enabled) return;
    receiver.current = (time) => {
      if (
        state.editing ||
        props.pointsApi?.editingId ||
        props.selectedUnitIds.length > 1 ||
        state.edge
      )
        return false;
      const card = playingSentence(rows, current?.layerId ?? layerId ?? undefined, time);
      return !!card && move(card, false, false, 'playhead');
    };
    return () => {
      receiver.current = null;
    };
  });
  const remember = useDesktopTimelineRecovery(
    props,
    tree,
    rows,
    current,
    !!state.editing || !!props.pointsApi?.editingId,
    move,
  );
  function handle(e: KeyboardEvent<HTMLElement>, card: TimelineTarget) {
    if (e.nativeEvent.isComposing || e.keyCode === 229) {
      // Keep IME Escape away from the legacy editor handler without cancelling the IME.
      if (
        e.target instanceof HTMLElement &&
        e.target.matches(
          '.timeline-annotation-input,.desktop-tx-alignment-editor,.desktop-tx-pin__input',
        )
      )
        e.stopPropagation();
      return;
    }
    if (
      e.target === e.currentTarget &&
      props.timelineKeys?.audition &&
      playbackKeyAction(e.nativeEvent) === 'playSegment'
    ) {
      e.preventDefault();
      e.stopPropagation();
      const range = focusAudition(rows, card, props.selectedUnitIds);
      if (range && !e.repeat) props.timelineKeys.audition(range.start, range.end);
      return;
    }
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const el = e.currentTarget;
    if (el.matches('.desktop-tx-pin__input,.desktop-tx-alignment-editor')) {
      if (e.key === 'Escape' || (card.point && e.key === 'Enter')) returning.current = card;
      return;
    }
    if (e.target !== el) {
      if (
        !(e.target instanceof HTMLElement) ||
        !e.target.matches('.timeline-annotation-input') ||
        !state.editing ||
        e.shiftKey
      )
        return;
      if (e.key === 'Enter' && !hasAudio && card.unit.timed === false && props.onNextBody) return;
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      const exit = () => {
        returning.current = card;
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
    if (props.selectedUnitIds.length > 1 && edgeKeyAction(e.nativeEvent) === 'cycleEdge') {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const extend = e.shiftKey && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key);
    const paging = e.key === 'PageUp' || e.key === 'PageDown';
    if (e.key === 'Escape' && props.selectedUnitIds.length > 1) {
      e.preventDefault();
      e.stopPropagation();
      move(card, false);
      return;
    }
    if (
      (e.shiftKey && !extend) ||
      (!paging &&
        !['Enter', 'F2', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(
          e.key,
        ))
    )
      return;
    // Respect reassigned desktop actions. Nudges only own arrows with an active boundary.
    const action = edgeKeyAction(e.nativeEvent);
    if ((action && !action.startsWith('nudgeEdge')) || playbackKeyAction(e.nativeEvent)) return;
    if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault();
      e.stopPropagation();
      if (card.point) {
        if (!e.repeat) props.pointsApi?.editPoint(card.unitId, card.unit.text);
        return;
      }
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
          () => editRequest.current === request && el.isConnected && document.activeElement === el,
        );
      }
      return;
    }

    e.preventDefault();
    e.stopPropagation();
    const vertical = e.key === 'ArrowUp' || e.key === 'ArrowDown';
    const next = paging
      ? timelinePage(rows, card, e.key, el, props.zoomPxPerSec, state.textLayout)
      : neighbor(rows, card, e.key, anchor.current ?? midpoint(card));
    if (next && next !== card) {
      move(next, vertical, extend && !card.point, 'browse');
    } else if (!extend && props.selectedUnitIds.length > 1) move(card, false);
  }

  const navigate: TimelineNavigation = (layer, id, entryOnly) => {
    if (!enabled || (entryOnly && (entry?.unitId !== id || entry.layerId !== layer))) return;
    const card = lookup.get(textKey(layer, id));
    if (!card || (entryOnly && entry !== card)) return;
    return {
      'data-timeline-target': '',
      tabIndex: entry === card ? 0 : -1,
      'aria-description': timelineDescription(props, card, current === card),
      onBlur: () => {
        editRequest.current++;
      },
      onFocus: (e) => {
        if (e.target !== e.currentTarget || !e.currentTarget.matches(':focus-visible')) return;
        remember(card);
        // A menu or dialog can return focus to any member of a batch.
        // Only explicit selection commands may collapse that range.
        if (moving.current || props.selectedUnitIds.length > 1) return;
        anchor.current = midpoint(card);
        if (current !== card || (!card.point && !state.focus && card.layerId !== layerId))
          move(card, false);
        else revealTimelineTarget(props, e.currentTarget, card);
      },
      onKeyDownCapture: (e) => handle(e, card),
    };
  };
  navigate.locate = (layer, id) => {
    const target = lookup.get(textKey(layer, id));
    if (target) move(target, false, false, 'browse');
  };
  navigate.pendingEntry = entry?.pending ? entry : undefined;
  // Shared IDs do not imply shared visibility. Extend in the same order as keyboard navigation.
  const rowUnits = (id: string) =>
    rows.find((row) => row[0]?.layerId === id)?.map((card) => card.unit);
  return { navigation: navigate, rowUnits };
}
