import { featureFlags } from '../ai/config/featureFlags';
import type { MergeRecordChoice } from '../app/desktopProjectReadPageAccess';
import type { AssetAllocation } from '../app/desktopProjectReadPageAccess';
import type { Locale } from '../i18n';
import type { MergePreviewView } from './DesktopTranscriptionMergeDialog';
export interface MergeUnit {
  id: string;
  startMs: number;
  endMs: number;
  speakerId: string | null;
}

export interface MergeSourceUnit {
  id: string;
  startMs: number | null;
  endMs: number | null;
  speakerId: string | null;
  sortOrder?: number;
}

/** Memory input, then a saved draft, then the official body. */
export function mergeBody(
  layerId: string | null,
  unitId: string,
  draft: { unitId: string; text: string } | null,
  units: readonly { id: string; text: string; draftText?: string | null }[] | undefined,
  keyOf: (layerId: string, unitId: string) => string,
): string {
  if (layerId === null) return '';
  if (draft?.unitId === keyOf(layerId, unitId)) return draft.text;
  const row = units?.find((unit) => unit.id === unitId);
  if (row?.draftText != null) return row.draftText;
  return row?.text ?? '';
}

export function timedUnits(units: readonly MergeSourceUnit[]): MergeUnit[] {
  return units.flatMap((unit) =>
    unit.startMs === null || unit.endMs === null
      ? []
      : [{ id: unit.id, startMs: unit.startMs, endMs: unit.endMs, speakerId: unit.speakerId }],
  );
}

/** Named speakers may span other speakers; unassigned segments stop at the next segment. */
export function nextMergeId(units: readonly MergeUnit[], id: string): string | null {
  const current = units.find((unit) => unit.id === id);
  if (current === undefined) return null;
  const next = units
    .filter(
      (unit) =>
        unit.id !== id &&
        (current.speakerId === null || unit.speakerId === current.speakerId) &&
        unit.startMs >= (current.speakerId === null ? current.startMs : current.endMs),
    )
    .sort((a, b) => a.startMs - b.startMs || (a.id < b.id ? -1 : 1))[0];
  return next?.speakerId === current.speakerId && next.startMs >= current.endMs ? next.id : null;
}

/** A selected run must include every intervening segment of this speaker. */
export function mergeTargetIds(
  units: readonly MergeSourceUnit[],
  unitId: string,
  selected: readonly string[] = [],
): string[] {
  const ordered = units
    .map((unit, index) => ({ unit, index }))
    .sort(
      (left, right) =>
        (left.unit.sortOrder ?? left.index) - (right.unit.sortOrder ?? right.index) ||
        left.unit.id.localeCompare(right.unit.id),
    )
    .map(({ unit }) => unit);
  const timed = timedUnits(units);
  const nextId = (id: string): string | null => {
    const index = ordered.findIndex((unit) => unit.id === id);
    const current = ordered[index];
    if (!current) return null;
    const later = ordered.slice(index + 1);
    const next =
      current.speakerId === null
        ? later[0]
        : later.find((unit) => unit.speakerId === current.speakerId);
    if (!next || next.speakerId !== current.speakerId) return null;
    if (
      current.startMs === null ||
      current.endMs === null ||
      next.startMs === null ||
      next.endMs === null
    )
      return next.id;
    return nextMergeId(timed, id) === next.id ? next.id : null;
  };
  if (selected.length < 2 || !selected.includes(unitId)) {
    const next = nextId(unitId);
    return next === null ? [] : [unitId, next];
  }
  const targets = ordered.filter((unit) => selected.includes(unit.id));
  if (targets.length !== selected.length) return [];
  for (let index = 1; index < targets.length; index++)
    if (nextId(targets[index - 1]!.id) !== targets[index]!.id) return [];
  return targets.map((unit) => unit.id);
}

export interface FrozenText {
  sources: string[];
  keep: string;
  remove: string;
}

export interface MergeOffer {
  operationId: string;
  preview: MergePreviewView;
  frozen: FrozenText;
}

export function frozenText(
  textOf: (unitId: string) => string,
  keepId: string,
  removeId: string,
  unitIds: readonly string[] = [keepId, removeId],
): FrozenText {
  return { keep: textOf(keepId), remove: textOf(removeId), sources: unitIds.map(textOf) };
}

export function sameText(left: FrozenText, right: FrozenText): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function sameEditor(
  now: {
    sessionId: string | null;
    textLayerId: string | null;
    textOf: (unitId: string) => string;
  },
  sessionId: string,
  textLayerId: string | null,
  frozen: FrozenText,
  preview: { keepId: string; removeId: string; unitIds?: string[] },
): boolean {
  const text = frozenText(now.textOf, preview.keepId, preview.removeId, preview.unitIds);
  return now.sessionId === sessionId && now.textLayerId === textLayerId && sameText(text, frozen);
}

export function samePair(opened: MergePreviewView, fresh: MergePreviewView): boolean {
  const ids = (preview: MergePreviewView) =>
    [...preview.earlier, ...preview.later].map((clip) => clip.id).join('\n');
  return (
    JSON.stringify(opened.unitIds) === JSON.stringify(fresh.unitIds) &&
    opened.keepId === fresh.keepId &&
    opened.removeId === fresh.removeId &&
    opened.gapMs === fresh.gapMs &&
    JSON.stringify(opened.droppedTimes ?? []) === JSON.stringify(fresh.droppedTimes ?? []) &&
    opened.noteCount === fresh.noteCount &&
    ids(opened) === ids(fresh)
  );
}

export function mergeWriteInput(
  open: MergeOffer,
  textLayerId: string | null,
  text: FrozenText,
  baseline: string,
  discard: string[],
  textOverrides: { layerId: string; text: string }[],
  assetAllocations?: AssetAllocation[],
  recordChoices?: MergeRecordChoice[],
) {
  return {
    ...(assetAllocations?.length ? { assetAllocations } : {}),
    ...(recordChoices?.length ? { recordChoices } : {}),
    keepId: open.preview.keepId,
    removeId: open.preview.removeId,
    ...(open.preview.unitIds === undefined ? {} : { unitIds: open.preview.unitIds }),
    operationId: open.operationId,
    separator: ' ',
    baseline,
    textOverrides:
      textLayerId === null || textOverrides.some((row) => row.layerId === textLayerId)
        ? textOverrides
        : [
            ...textOverrides,
            { layerId: textLayerId, text: text.sources.filter((body) => body !== '').join(' ') },
          ],
    ...(discard.length === 0 ? {} : { discardAudioIds: discard }),
    ...(textLayerId === null ? {} : { textLayerId, keepText: text.keep, removeText: text.remove }),
  };
}

/** Freeze the visible editor overlay without promoting it to official text. */
export function mergeEditorPreview(
  preview: MergePreviewView,
  textLayerId: string | null,
  frozen: FrozenText,
  name?: Record<string, string>,
): MergePreviewView {
  if (textLayerId === null || preview.texts === undefined) return preview;
  const result = frozen.sources.filter((body) => body !== '').join(' ');
  const texts = [...(preview.texts ?? [])];
  const index = texts.findIndex((row) => row.layerId === textLayerId);
  const row = texts[index] ?? {
    layerId: textLayerId,
    name: name ?? {},
    official: '',
    draft: null,
    result: '',
  };
  if (index < 0 && result === '') return preview;
  const next = { ...row, draft: result === row.official ? row.draft : result, result };
  if (index < 0) texts.push(next);
  else texts[index] = next;
  return { ...preview, texts };
}

export function mergeOffer(
  preview: MergePreviewView,
  editor: {
    textOf: (id: string) => string;
    textLayerId: string | null;
    textLayerName?: Record<string, string> | undefined;
  },
): MergeOffer {
  const frozen = frozenText(editor.textOf, preview.keepId, preview.removeId, preview.unitIds);
  return {
    operationId: crypto.randomUUID(),
    preview: mergeEditorPreview(preview, editor.textLayerId, frozen, editor.textLayerName),
    frozen,
  };
}

export function bindMergeShortcut(input: {
  blocked: boolean;
  selected: () => string | null;
  ask: (unitId: string) => void;
}) {
  const onKey = (event: KeyboardEvent) => {
    if (
      !(event.metaKey || event.ctrlKey) ||
      event.shiftKey ||
      event.altKey ||
      event.key.toLowerCase() !== 'm'
    )
      return;
    if (input.blocked) {
      event.preventDefault();
      return;
    }
    const target = event.target;
    const field =
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      (target instanceof HTMLElement && target.isContentEditable);
    const annotation =
      target instanceof HTMLElement && target.closest('.timeline-annotation-input') !== null;
    if (field && !annotation) return;
    event.preventDefault();
    const unitId = input.selected();
    if (unitId !== null) input.ask(unitId);
  };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}

export { useAfterFullView } from './useDesktopFullViewCommand';

export interface MergeControllerInput {
  locale: Locale;
  viewRevision?: number;
  sessionId: string | null;
  units: readonly MergeSourceUnit[];
  selectedUnitId: string | null;
  selectedUnitIds?: readonly string[];
  textLayerId: string | null;
  textLayerName?: Record<string, string> | undefined;
  textOf: (unitId: string) => string;
  prepareText: () => Promise<boolean>;
  filterActive?: boolean;
  clearFilter?: () => void;
  onCommitted?: () => void;
  desktopCall: ((sessionId: string, method: string, args: unknown) => Promise<unknown>) | undefined;
  reload: () => Promise<unknown>;
}

export function desktopMergeUnitIds(
  { units, selectedUnitIds }: MergeControllerInput,
  unitId: string,
) {
  return mergeTargetIds(
    units,
    unitId,
    featureFlags.desktopTranscriptionBatchEditingEnabled ? selectedUnitIds : [],
  );
}
