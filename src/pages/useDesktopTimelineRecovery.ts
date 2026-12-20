import { useLayoutEffect, useRef } from 'react';
import { recoveryTarget } from './desktopTimelineRecovery';
import { timelineElement } from './desktopTimelineFocus';
import type { TimelineRow, TimelineTarget } from './desktopTimelineNavigation';
import type { DesktopTranscriptionLaneProps } from './desktopTranscriptionLaneProps';
import type { LayerTreeRow } from './desktopTranscriptionLayerTree';

type Snapshot = {
  scope: string;
  rows: readonly TimelineRow[];
  tree: readonly LayerTreeRow[];
  paired: boolean;
  revision: number;
  current: TimelineTarget | undefined;
};
const headers = '.desktop-tx-layer-label,.desktop-tx-layer-strip__body,.desktop-tx-layer-chevron';
const subnav = '.desktop-rail-subnav__item';
const keyFocus = { focusVisible: true, preventScroll: true };
function header(root: HTMLElement, id: string, folded: boolean) {
  const layer = '[data-layer-id="' + CSS.escape(id) + '"]';
  return root.querySelector<HTMLElement>(
    folded
      ? '.desktop-tx-layer-strip' + layer + ' .desktop-tx-layer-strip__body'
      : layer + ' .desktop-tx-layer-label',
  );
}

export function useDesktopTimelineRecovery(
  props: DesktopTranscriptionLaneProps,
  tree: readonly LayerTreeRow[],
  rows: readonly TimelineRow[],
  current: TimelineTarget | undefined,
  editing: boolean,
  move: (card: TimelineTarget, vertical: boolean) => void,
) {
  const previous = useRef<Snapshot | null>(null);
  const origin = useRef<TimelineTarget | undefined>(undefined);
  const folded = useRef<TimelineTarget | undefined>(undefined);
  const removed = useRef(new Map<string, string>());
  const frame = useRef(0);
  const latest = useRef({ move, rows, editing, select: props.onSelectUnit });
  useLayoutEffect(() => {
    const reset = () => {
      origin.current = folded.current = undefined;
      cancelAnimationFrame(frame.current);
    };
    document.addEventListener('pointerdown', reset, true);
    return () => {
      document.removeEventListener('pointerdown', reset, true);
      reset();
    };
  }, []);
  useLayoutEffect(() => {
    latest.current = { move, rows, editing, select: props.onSelectUnit };
    const root = props.tierRootRef?.current;
    const scope = JSON.stringify([props.sessionId, props.manuscriptId, props.layerId]);
    const paired = !!props.paired,
      revision = props.viewRevision ?? 0;
    const prev = previous.current;
    previous.current = { scope, rows, tree, paired, revision, current };
    if (!root || !prev || scope !== prev.scope) {
      origin.current = folded.current = undefined;
      removed.current.clear();
      cancelAnimationFrame(frame.current);
      return;
    }
    const active = document.activeElement;
    // A dialog with a removed opener falls back to the main landmark.
    const lost = active === document.body || active === root.closest('main');
    const inHeader = active?.closest(headers) && root.contains(active);
    const switching = active?.matches(subnav + ':focus-visible');
    const restore = (target: TimelineTarget, selectionOnly = false) => {
      cancelAnimationFrame(frame.current);
      // Wait for dialog cleanup and for selection pruning against the refreshed rows.
      frame.current = requestAnimationFrame(() => {
        if (!root.isConnected || root.hidden || latest.current.editing) return;
        const node = document.activeElement;
        if (
          !selectionOnly &&
          node !== document.body &&
          node !== active &&
          node !== root.closest('main')
        )
          return;
        if (document.querySelector('[role="dialog"][aria-modal="true"]:not([hidden])')) return;
        const card = latest.current.rows
          .find((r) => r[0]?.layerId === target.layerId)
          ?.find((c) => c.unitId === target.unitId);
        if (!card) return;
        if (selectionOnly) {
          origin.current = card;
          latest.current.select(card.unit, undefined, false);
        } else latest.current.move(card, false);
      });
    };
    if (prev.paired !== paired) {
      if (!switching) return;
      if (paired) {
        const cell = root
          .closest('.desktop-tx-workspace')
          ?.querySelector<HTMLElement>(
            '[data-paired-unit][data-selected="true"] button.desktop-paired-reading__cell',
          );
        cell?.focus(keyFocus);
      } else if (current) restore(current);
      return;
    }
    if (paired || editing || prev.rows === rows) return;
    const pending = folded.current;
    if (pending && (lost || inHeader)) {
      const back = rows
        .find((r) => r[0]?.layerId === pending.layerId)
        ?.find((c) => c.unitId === pending.unitId);
      if (back) {
        folded.current = undefined;
        restore(back);
        return;
      }
    }
    const source = prev.current ?? origin.current;
    if (!source) return;
    const id = source.layerId;
    const before = prev.rows.find((r) => r[0]?.layerId === id);
    const from = before?.find((c) => c.unitId === source.unitId);
    if (!before || !from) return;
    const after = rows.find((r) => r[0]?.layerId === id);
    const row = tree.find((r) => r.layerId === id);
    if (!after && (row?.folded || !row)) {
      if (!inHeader && !lost && active !== timelineElement(root, from)) return;
      let host = prev.tree.find((r) => r.layerId === id)?.hostId;
      while (host && !tree.some((r) => r.layerId === host))
        host = prev.tree.find((r) => r.layerId === host)?.hostId;
      const target = row?.folded ? header(root, id, true) : host && header(root, host, false);
      if (target) {
        folded.current = from;
        target.focus(keyFocus);
      }
      return;
    }
    const filtered = revision !== prev.revision;
    if (!filtered && !origin.current) return;
    if (!after) {
      if (lost) {
        folded.current = from;
        header(root, id, false)?.focus(keyFocus);
      }
      return;
    }
    if (
      !filtered &&
      before.length === after.length &&
      after[(from.position ?? 1) - 1]?.unitId === from.unitId
    )
      return;
    const next = recoveryTarget(before, after, from, filtered, removed.current);
    if (!next) return;
    if (lost || active === timelineElement(root, from)) restore(next);
    else if (filtered && !next.point) restore(next, true);
  });
  return (card: TimelineTarget) => {
    origin.current = card;
    folded.current = undefined;
  };
}
