import { featureFlags } from '../ai/config/featureFlags';
import type { FormTextSelection } from '../utils/desktopFormTextSelection';
import type { CreateTarget } from './desktopTranscriptionEdgeActions';
import type { TimedEdgeUnit } from './desktopTranscriptionEdge';
import { contextTargetIds } from './desktopTranscriptionMenuContext';
import type { TranscriptionMetadata } from './useDesktopTranscriptionMetadataController';
import type { CSSProperties } from 'react';
import { buildSpeakerLayerLayoutWithOptions } from '../utils/speakerLayerLayout';

export type SpeakerLaneMode = 'single' | 'auto' | 'one-per-speaker';

export interface SpeakerLaneUnit {
  id: string;
  /** Seconds, the unit the layout function already uses. */
  startTime: number;
  endTime: number;
  speakerId: string | null;
}

export interface SpeakerLaneCard {
  row: number;
  front: boolean;
  speakerId: string | null;
  cycle: { index: number; total: number } | null;
  cycleGroupId: string | null;
  nextUnitId: string | null;
  windowExpanded: boolean;
  overlapControl: boolean;
}

export interface SpeakerLaneChrome {
  conflictPanel?: import('react').ReactNode;
  metadata?: TranscriptionMetadata;
  layoutOf: (layerId: string) => SpeakerLaneLayout | undefined;
  canLock?: (layerId: string) => boolean;
  modeOf: (layerId: string) => SpeakerLaneMode;
  nameOf: (speakerId: string | null) => string;
  isSpeakerLayer?: (layerId: string) => boolean;
  menu: {
    recent: { id: string; name: string }[];
    rest: { id: string; name: string }[];
  };
  setMode: (layerId: string, mode: SpeakerLaneMode) => void;
  cycle: (layerId: string, unitId: string) => void;
  toggleWindow?: (layerId: string, unitId: string) => void;
  lock: (layerId: string) => void;
  clearConflicts: (layerId: string) => void;
  recipients?: (
    id: string,
    targets: readonly string[],
  ) => import('./desktopTranscriptionSpeakerMenuItem').RecipientMenu;
  assign: (unitId: string, speakerId: string, unitIds?: readonly string[]) => void;
  clear: (unitId: string, unitIds?: readonly string[]) => void;
  newSpeaker?: (unitId: string, unitIds?: readonly string[]) => void;
}

export interface SpeakerLaneLayout {
  cards: Map<string, SpeakerLaneCard>;
  rowCount: number;
  /** Overlap places. Only single-row layout counts them; the header shows the number. */
  overlapCount: number;
  conflictSpeakerIds: string[];
}

const ROW_TOP = 4;

export function readLaneModes(raw: string | null): Record<string, SpeakerLaneMode> {
  if (raw === null) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const modes: Record<string, SpeakerLaneMode> = {};
    for (const [layerId, value] of Object.entries(parsed)) {
      if (value === 'single' || value === 'auto' || value === 'one-per-speaker') {
        modes[layerId] = value;
      }
    }
    return modes;
  } catch {
    return {};
  }
}

/**
 * Paint rows for one layer. Single stays one row and cycles. One-per-speaker reads locks as
 * preferences and does not return a map to store. Callers must not write `cards` back.
 */
export function layoutSpeakerLane(
  units: readonly SpeakerLaneUnit[],
  mode: SpeakerLaneMode,
  locks: Readonly<Record<string, number>>,
  cycleStep: number | Readonly<Record<string, number>> = 0,
  expandedGroups: readonly string[] = [],
): SpeakerLaneLayout {
  // Ordered, disjoint intervals have no cycles, locks or expanded windows in single mode.
  if (
    mode === 'single' &&
    units.every(
      (unit, i) =>
        unit.startTime < unit.endTime && (i === 0 || units[i - 1]!.endTime <= unit.startTime),
    )
  ) {
    const cards = new Map<string, SpeakerLaneCard>();
    for (const unit of units)
      cards.set(unit.id, {
        row: 0,
        front: true,
        speakerId: unit.speakerId,
        cycle: null,
        cycleGroupId: null,
        nextUnitId: null,
        windowExpanded: false,
        overlapControl: true,
      });
    return { cards, rowCount: 1, overlapCount: 0, conflictSpeakerIds: [] };
  }
  const laid = buildSpeakerLayerLayoutWithOptions(
    [...units],
    mode === 'one-per-speaker'
      ? { trackMode: 'multi-speaker-fixed', laneLockMap: locks }
      : mode === 'auto'
        ? { trackMode: 'multi-auto', laneLockMap: locks }
        : { trackMode: 'single' },
  );
  const cards = new Map<string, SpeakerLaneCard>();
  const cycleOrder =
    mode === 'single' ? singleRowCycleOrder(units, laid.placements) : new Map<string, string[]>();
  const cycleKeys = new Map([...cycleOrder].map(([id, order]) => [id, JSON.stringify(order)]));
  let overlapCount = 0;
  let expandedRows = 1;
  for (const unit of units) {
    const placement = laid.placements.get(unit.id);
    const order = placement === undefined ? undefined : cycleOrder.get(placement.overlapGroupId);
    const pile = order !== undefined && order.length > 1 ? order : undefined;
    const cycleGroupId =
      pile === undefined ? null : (cycleKeys.get(placement!.overlapGroupId) ?? null);
    const step = typeof cycleStep === 'number' ? cycleStep : (cycleStep[cycleGroupId ?? ''] ?? 0);
    const index = pile === undefined ? 0 : step % pile.length;
    const frontId = pile === undefined ? unit.id : pile[index];
    const expanded = cycleGroupId !== null && expandedGroups.includes(cycleGroupId);
    const expandedOrder = expanded ? [frontId, ...pile!.filter((id) => id !== frontId)] : [];
    if (expanded) expandedRows = Math.max(expandedRows, expandedOrder.length);
    cards.set(unit.id, {
      row: expanded
        ? expandedOrder.indexOf(unit.id)
        : mode === 'single'
          ? 0
          : (placement?.subTrackIndex ?? 0),
      front: expanded || frontId === unit.id,
      speakerId: unit.speakerId,
      cycle: pile === undefined ? null : { index: index + 1, total: pile.length },
      cycleGroupId,
      nextUnitId: pile?.[(index + 1) % pile.length] ?? null,
      windowExpanded: expanded,
      overlapControl: frontId === unit.id,
    });
  }
  if (mode === 'single') {
    for (const group of laid.overlapGroups) {
      if (group.speakerCount > 1) overlapCount += 1;
    }
  }
  return {
    cards,
    rowCount: mode === 'single' ? expandedRows : Math.max(1, laid.subTrackCount),
    overlapCount,
    conflictSpeakerIds: mode === 'auto' ? laid.lockConflictSpeakerIds : [],
  };
}

export function speakerCardFrame(
  layout: SpeakerLaneLayout | undefined,
  unitId: string,
): CSSProperties | undefined {
  if (layout === undefined) return undefined;
  const card = layout.cards.get(unitId);
  if (card === undefined) return undefined;
  const stacked = layout.rowCount > 1;
  if (!stacked && card.cycle === null) return undefined;
  return {
    ...(stacked
      ? {
          top: `calc(${ROW_TOP}px + var(--lane-height, 54px) / ${layout.rowCount} * ${card.row})`,
          height: `calc(var(--lane-height, 54px) / ${layout.rowCount} - 8px)`,
          bottom: 'auto',
        }
      : {}),
    visibility: card.front ? 'visible' : 'hidden',
    zIndex: card.front ? 3 : 1,
  };
}

/** Shared auto rows have no single identity; never guess one from their first card. */
export function laneSpeakerAt(
  layout: SpeakerLaneLayout | undefined,
  offsetY: number,
  mode: SpeakerLaneMode = 'auto',
  height = (layout?.rowCount ?? 1) * 54,
): string | null | undefined {
  if (!layout || mode === 'single' || offsetY < ROW_TOP) return undefined;
  const row = Math.floor(offsetY / (height / layout.rowCount));
  if (row >= layout.rowCount) return undefined;
  const speakers = new Set(
    [...layout.cards.values()].filter((card) => card.row === row).map((card) => card.speakerId),
  );
  return speakers.size === 1 ? [...speakers][0] : undefined;
}

export function laneCreateTarget(
  chrome: SpeakerLaneChrome | undefined,
  layerId: string | null,
  event: { clientY: number; currentTarget: HTMLElement },
  units?: readonly TimedEdgeUnit[],
): CreateTarget {
  const speakerId = laneSpeakerAt(
    chrome?.layoutOf(layerId ?? ''),
    event.clientY - event.currentTarget.getBoundingClientRect().top,
    chrome?.modeOf(layerId ?? ''),
    event.currentTarget.getBoundingClientRect().height,
  );
  return {
    ...(layerId === null ? {} : { layerId }),
    ...(units === undefined ? {} : { units }),
    ...(speakerId === undefined ? {} : { speakerId }),
  };
}

export function lanePaintHeight(
  stored: number | null | undefined,
  rowCount: number,
): number | undefined {
  if (rowCount <= 1) return undefined;
  return (stored ?? 54) * rowCount;
}

/** One front card per overlap group, in start order. A chain shares that order. */
function singleRowCycleOrder(
  units: readonly SpeakerLaneUnit[],
  placements: ReadonlyMap<string, { overlapGroupId: string }>,
): Map<string, string[]> {
  const members = new Map<string, SpeakerLaneUnit[]>();
  for (const unit of units) {
    const groupId = placements.get(unit.id)?.overlapGroupId;
    if (groupId === undefined) continue;
    const list = members.get(groupId) ?? [];
    list.push(unit);
    members.set(groupId, list);
  }
  const order = new Map<string, string[]>();
  for (const [groupId, list] of members) {
    order.set(
      groupId,
      [...list]
        .sort(
          (left, right) =>
            left.startTime - right.startTime ||
            left.endTime - right.endTime ||
            left.id.localeCompare(right.id),
        )
        .map((unit) => unit.id),
    );
  }
  return order;
}

/** The painted row of the selected segment on this layer. Another layer, or no speaker, is null. */
export function laneLockRow(
  units: readonly { id: string; speakerId: string | null }[],
  selectedUnitId: string | null,
  cards: ReadonlyMap<string, { row: number }> | undefined,
): { speakerId: string; row: number } | null {
  const unit = units.find((item) => item.id === selectedUnitId);
  if (unit?.speakerId == null) return null;
  const row = cards?.get(unit.id)?.row;
  return row === undefined ? null : { speakerId: unit.speakerId, row };
}

/** Current manuscript first. Legacy menus keep just the last three speakers. */
export function speakerMenuOrder(
  speakers: readonly {
    id: string;
    name: string;
    code?: string;
    menuName?: string;
    searchName?: string;
    manuscriptLastUsed?: string;
  }[],
  units: readonly {
    speakerId: string | null;
    updatedAt: string;
    recipientIds?: readonly string[];
  }[],
): { recent: { id: string; name: string }[]; rest: { id: string; name: string }[] } {
  const latest = new Map<string, string>();
  if (featureFlags.desktopInterlocutorsEnabled)
    for (const row of speakers) {
      if (row.manuscriptLastUsed !== undefined) latest.set(row.id, row.manuscriptLastUsed);
    }
  for (const unit of units) {
    if (featureFlags.desktopInterlocutorsEnabled)
      for (const id of unit.recipientIds ?? []) {
        if (!latest.has(id) || (latest.get(id) ?? '') < unit.updatedAt)
          latest.set(id, unit.updatedAt);
      }
    if (unit.speakerId === null) continue;
    const prev = latest.get(unit.speakerId);
    if (prev === undefined || unit.updatedAt > prev) latest.set(unit.speakerId, unit.updatedAt);
  }
  const named = speakers.map((speaker) => ({
    id: speaker.id,
    name: speaker.menuName ?? speaker.name,
    ...(speaker.searchName ? { searchName: speaker.searchName } : {}),
    ...(speaker.code ? { code: speaker.code } : {}),
  }));
  const recentIds = [...latest.entries()]
    .sort((left, right) => right[1].localeCompare(left[1]) || left[0].localeCompare(right[0]))
    .slice(0, featureFlags.desktopInterlocutorsEnabled ? undefined : 3)
    .map(([id]) => id);
  const byId = new Map(named.map((row) => [row.id, row]));
  const current = new Set(recentIds);
  const recent = recentIds.flatMap((id) => {
    const speaker = byId.get(id);
    return speaker === undefined ? [] : [speaker];
  });
  const rest = named
    .filter((speaker) => !current.has(speaker.id))
    .sort((left, right) => left.name.localeCompare(right.name, 'zh'));
  return { recent, rest };
}

export function laneLabelProps(
  chrome: SpeakerLaneChrome | undefined,
  layerId: string,
  timed = true,
) {
  if (!timed || chrome === undefined) return {};
  const layout = chrome.layoutOf(layerId);
  if (!layout) return {};
  return {
    ...(layout !== undefined && layout.overlapCount > 0
      ? { overlapCount: layout.overlapCount }
      : {}),
    lane: {
      mode: chrome.modeOf(layerId),
      lockable: chrome.canLock?.(layerId) ?? true,
      conflicts: (layout?.conflictSpeakerIds.length ?? 0) > 0,
      onMode: (mode: SpeakerLaneMode) => chrome.setMode(layerId, mode),
      onLock: () => chrome.lock(layerId),
      onClearConflicts: () => chrome.clearConflicts(layerId),
    },
  };
}

export function speakerMenuProps(
  chrome: SpeakerLaneChrome | undefined,
  layers:
    | readonly { id?: string; units: readonly { id: string; speakerId?: string | null }[] }[]
    | undefined,
  menu: {
    unitId: string;
    layerId?: string;
    unitIds?: readonly string[];
    formSelection?: FormTextSelection;
    formMenuAnchor?: HTMLElement;
  } | null,
  close: () => void,
  textLayerId?: string | null,
) {
  if (chrome === undefined || menu === null) return {};
  const unitId = menu.unitId;
  const recordLayer = menu.layerId ?? textLayerId ?? undefined;
  const targets =
    featureFlags.desktopInterlocutorsEnabled &&
    !featureFlags.desktopTranscriptionBatchEditingEnabled
      ? [unitId]
      : contextTargetIds(unitId, menu.unitIds ?? []);
  return {
    metadataItems: chrome.metadata?.items(
      unitId,
      recordLayer,
      menu.unitIds,
      menu.formSelection,
      menu.formMenuAnchor,
    ),
    speakers: {
      recent: chrome.menu.recent,
      rest: chrome.menu.rest,
      currentId: speakerOn(layers, unitId),
      recipients: chrome.recipients?.(unitId, targets),
      values: targets.map((id) => speakerOn(layers, id)),
      onAssign: (speakerId: string) => {
        chrome.assign(unitId, speakerId, menu.unitIds);
        close();
      },
      ...(chrome.newSpeaker === undefined
        ? {}
        : {
            onCreate: () => {
              chrome.newSpeaker?.(unitId, menu.unitIds);
              close();
            },
          }),
      onClear: () => {
        chrome.clear(unitId, menu.unitIds);
        close();
      },
    },
  };
}

function speakerOn(
  layers: readonly { units: readonly { id: string; speakerId?: string | null }[] }[] | undefined,
  unitId: string,
): string | null {
  for (const layer of layers ?? []) {
    const unit = layer.units.find((item) => item.id === unitId);
    if (unit) return unit.speakerId ?? null;
  }
  return null;
}

export function speakerPaint(
  chrome: SpeakerLaneChrome | undefined,
  layerId: string,
  unitId: string,
  showName = true,
  speakerId: string | null = null,
  placement: 'time' | 'text' = 'time',
) {
  const layout = placement === 'time' ? chrome?.layoutOf(layerId) : undefined;
  const card = layout?.cards.get(unitId);
  const frameStyle = speakerCardFrame(layout, unitId);
  const name =
    showName && chrome?.isSpeakerLayer?.(layerId) !== false
      ? (chrome?.nameOf(speakerId ?? card?.speakerId ?? null) ?? '')
      : '';
  return {
    ...(frameStyle === undefined ? {} : { frameStyle }),
    ...(name === '' ? {} : { speakerName: name }),
    ...(card?.cycle === null || card?.cycle === undefined || !card.overlapControl
      ? {}
      : {
          overlapCycleIndicator: card.cycle,
          onCycleOverlap: () => chrome?.cycle(layerId, unitId),
          ...(chrome?.toggleWindow === undefined
            ? {}
            : {
                overlapWindowExpanded: card.windowExpanded,
                onToggleOverlapWindow: () => chrome.toggleWindow?.(layerId, unitId),
              }),
        }),
  };
}

export function metadataPaint(
  chrome: SpeakerLaneChrome | undefined,
  layerId: string | null,
  unitId: string,
) {
  if (layerId === null) return {};
  return chrome?.metadata?.paint(unitId, layerId) ?? {};
}

const MODE_KEY = 'jieyu.desktop.laneMode.';

export function readMode(manuscriptId: string): string | null {
  try {
    return window.localStorage.getItem(MODE_KEY + manuscriptId);
  } catch {
    return null;
  }
}

export function writeMode(manuscriptId: string, value: string) {
  try {
    window.localStorage.setItem(MODE_KEY + manuscriptId, value);
  } catch {
    // A view preference only.
  }
}
