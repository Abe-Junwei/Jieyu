import { featureFlags } from '../ai/config/featureFlags';
import type { ContentNote, DesktopProjectRead } from '../app/desktopProjectReadPageAccess';

/** Segment search and filtering. Match ranges are original-text offsets, never normalized indexes. */

export type SegmentCertainty = 'certain' | 'uncertain' | 'not_understood' | 'unmarked';
export type SegmentNoteChoice = 'present' | 'absent';

export interface SegmentFilterCriteria {
  /** `null` is every layer. An independent root excludes every other layer. */
  layers: readonly string[] | null;
  query: string;
  speakers: readonly (string | null)[] | null;
  recipients?: readonly (string | null)[] | null;
  certainty: readonly SegmentCertainty[] | null;
  notes: readonly SegmentNoteChoice[] | null;
}

export interface SegmentFilterLayer {
  id: string;
  name: string;
  sortOrder: number;
  hostLayerId: string | null;
  contentType?: string;
}

export interface SegmentFilterUnit {
  id: string;
  ownerLayerId: string;
  textLayerId: string;
  speakerId: string | null;
  recipientIds?: readonly string[] | undefined;
  audience?: 'everyone' | 'unknown' | null | undefined;
  parentUnitId?: string | null | undefined;
  text: string;
  textId: string | null;
  selfCertainty: Exclude<SegmentCertainty, 'unmarked'> | null;
  sortOrder: number;
  startMs: number | null;
  endMs: number | null;
}

export interface SegmentFilterNote {
  anchorKind: 'unit' | 'unit_text';
  unitId: string | null;
  unitTextId: string | null;
  attachment?: 'active' | 'detached';
  text?: string;
}

export interface SegmentPreviewLayer {
  layerId: string;
  layerName: string;
  text: string;
  ranges: readonly [number, number][];
  certainty: SegmentFilterUnit['selfCertainty'];
}

export interface SegmentFilterInput {
  mainLayerId: string;
  layers: readonly SegmentFilterLayer[];
  units: readonly SegmentFilterUnit[];
  notes: readonly SegmentFilterNote[];
  criteria: SegmentFilterCriteria;
  /** Ids frozen when the criteria were applied. Members that no longer match stay, marked stale. */
  snapshot?: readonly string[];
}

export interface SegmentSummary {
  layerId: string;
  layerName: string;
  text: string;
  ranges: readonly [number, number][];
  excerpt: string;
}

export interface SegmentFilterRow {
  unitId: string;
  rootLayerId: string;
  trackLayerId: string;
  sortOrder: number;
  startMs: number | null;
  endMs: number | null;
  speakerId: string | null;
  recipientIds?: readonly string[] | undefined;
  audience?: 'everyone' | 'unknown' | null | undefined;
  parentUnitId?: string | null | undefined;
  bodyLayerId: string;
  body: string;
  bodyRanges: readonly [number, number][];
  summaries: readonly SegmentSummary[];
  preview: readonly SegmentPreviewLayer[];
  noteTexts: readonly string[];
  stale: boolean;
}

export interface SegmentFilterGroup {
  rootLayerId: string;
  name: string;
  showHeader: boolean;
  count: number;
  rows: readonly SegmentFilterRow[];
}

export interface SegmentFilterResult {
  active: boolean;
  groups: readonly SegmentFilterGroup[];
  hitCount: number;
  totalCount: number;
  titleCount: number;
  showRatio: boolean;
  matchedUnitIds: readonly string[];
  /** `null` leaves every track unchanged. An array hides every other unit, including on dependent layers. */
  shownUnitIds: readonly string[] | null;
  staleUnitIds: readonly string[];
}

interface Grapheme {
  start: number;
  end: number;
  normalized: string;
}

interface LayerText {
  layerId: string;
  text: string;
  textId: string | null;
  certainty: SegmentFilterUnit['selfCertainty'];
}

interface Segment {
  unitId: string;
  rootLayerId: string;
  trackLayerId: string;
  sortOrder: number;
  startMs: number | null;
  endMs: number | null;
  speakerId: string | null;
  recipientIds?: readonly string[] | undefined;
  audience?: 'everyone' | 'unknown' | null | undefined;
  parentUnitId?: string | null | undefined;
  texts: Map<string, LayerText>;
}

const chosen = (values: readonly unknown[] | null | undefined) => (values?.length ?? 0) > 0;

export function segmentCriteriaActive(criteria: SegmentFilterCriteria): boolean {
  return (
    criteria.layers !== null ||
    criteria.query.trim() !== '' ||
    chosen(criteria.speakers) ||
    chosen(criteria.recipients) ||
    chosen(criteria.certainty) ||
    chosen(criteria.notes)
  );
}

/** NFKC, then one case fold. Final sigma maps to σ on both sides, so ΟΣ and ος compare equal. */
function fold(text: string): string {
  return text.normalize('NFKC').toLowerCase().replaceAll('ς', 'σ');
}

function graphemes(text: string): Grapheme[] {
  return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map(
    (part) => ({
      start: part.index,
      end: part.index + part.segment.length,
      normalized: fold(part.segment),
    }),
  );
}

/** Substring match after NFKC and case folding. A hit that lands inside a grapheme covers that whole grapheme. */
export function textMatchRanges(text: string, query: string): [number, number][] {
  const needle = fold(query.trim());
  if (needle === '') return [];
  const parts = graphemes(text);
  const owner: number[] = [];
  let normalized = '';
  parts.forEach((part, index) => {
    for (let size = 0; size < part.normalized.length; size += 1) owner.push(index);
    normalized += part.normalized;
  });
  const ranges: [number, number][] = [];
  let from = 0;
  while (from < owner.length) {
    const at = normalized.indexOf(needle, from);
    if (at < 0 || at + needle.length > owner.length) break;
    const last = owner[at + needle.length - 1]!;
    ranges.push([parts[owner[at]!]!.start, parts[last]!.end]);
    let next = at;
    while (next < owner.length && owner[next]! <= last) next += 1;
    from = next;
  }
  return ranges;
}

export function textMatchExcerpt(
  text: string,
  range: readonly [number, number],
  context = 8,
): string {
  const parts = graphemes(text);
  if (parts.length === 0) return '';
  const first = Math.max(
    0,
    parts.findIndex((part) => part.end > range[0]),
  );
  const lastHit = parts.findIndex((part) => part.end >= range[1]);
  const from = Math.max(0, first - context);
  const to = Math.min(parts.length, (lastHit < 0 ? parts.length : lastHit + 1) + context);
  const slice = text.slice(parts[from]!.start, parts[to - 1]!.end);
  return `${from > 0 ? '…' : ''}${slice}${to < parts.length ? '…' : ''}`;
}

function rootOf(layerId: string, layers: ReadonlyMap<string, SegmentFilterLayer>): string {
  let current = layerId;
  const seen = new Set<string>();
  while (!seen.has(current)) {
    seen.add(current);
    const host = layers.get(current)?.hostLayerId;
    if (host == null || !layers.has(host)) return current;
    current = host;
  }
  return current;
}

function scopeOf(
  input: SegmentFilterInput,
  layers: ReadonlyMap<string, SegmentFilterLayer>,
): { roots: Set<string>; texts: Set<string> } {
  const roots = [...layers.values()].filter(
    (layer) => layer.contentType !== 'point' && rootOf(layer.id, layers) === layer.id,
  );
  const selected = input.criteria.layers;
  const independent = roots
    .filter((layer) => layer.id !== input.mainLayerId && selected?.includes(layer.id))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
  if (selected === null) {
    const texts = new Set(
      [...layers.values()]
        .filter((layer) => layer.contentType !== 'point')
        .map((layer) => layer.id),
    );
    return { roots: new Set(roots.map((layer) => layer.id)), texts };
  }
  if (independent.length > 0) {
    const root = independent[0]!.id;
    return { roots: new Set([root]), texts: new Set([root]) };
  }
  return {
    roots: new Set([input.mainLayerId]),
    texts: new Set(selected.filter((id) => rootOf(id, layers) === input.mainLayerId)),
  };
}

function segmentsOf(
  input: SegmentFilterInput,
  roots: ReadonlySet<string>,
  texts: ReadonlySet<string>,
  layers: ReadonlyMap<string, SegmentFilterLayer>,
): Segment[] {
  const owners = new Map<string, string>();
  const byId = new Map<string, Segment>();
  for (const unit of input.units) {
    if (!texts.has(unit.textLayerId)) continue;
    const rootLayerId = owners.get(unit.ownerLayerId) ?? rootOf(unit.ownerLayerId, layers);
    owners.set(unit.ownerLayerId, rootLayerId);
    if (!roots.has(rootLayerId)) continue;
    const segment = byId.get(unit.id) ?? {
      unitId: unit.id,
      rootLayerId,
      trackLayerId: unit.ownerLayerId,
      sortOrder: unit.sortOrder,
      startMs: unit.startMs,
      endMs: unit.endMs,
      speakerId: unit.speakerId,
      recipientIds: unit.recipientIds,
      audience: unit.audience,
      parentUnitId: unit.parentUnitId,
      texts: new Map(),
    };
    segment.texts.set(unit.textLayerId, {
      layerId: unit.textLayerId,
      text: unit.text,
      textId: unit.textId,
      certainty: unit.selfCertainty,
    });
    byId.set(unit.id, segment);
  }
  return [...byId.values()];
}

function hasNote(
  segment: Segment,
  notes: readonly SegmentFilterNote[],
  texts: ReadonlySet<string>,
): boolean {
  const textIds = new Set(
    [...segment.texts.values()].flatMap((text) =>
      texts.has(text.layerId) && text.textId !== null ? [text.textId] : [],
    ),
  );
  return notes.some(
    (note) =>
      note.attachment !== 'detached' &&
      ((note.anchorKind === 'unit' && note.unitId === segment.unitId) ||
        (note.anchorKind === 'unit_text' &&
          note.unitTextId !== null &&
          textIds.has(note.unitTextId))),
  );
}

function recipientKeys(
  unit: Pick<SegmentFilterUnit, 'recipientIds' | 'audience'>,
): readonly (string | null)[] {
  if (unit.audience) return ['@' + unit.audience];
  return unit.recipientIds?.length ? unit.recipientIds : [null];
}

function matches(segment: Segment, input: SegmentFilterInput, texts: ReadonlySet<string>): boolean {
  const { criteria } = input;
  const query = criteria.query.trim();
  const textOk =
    query === '' ||
    [...segment.texts.values()].some(
      (text) => texts.has(text.layerId) && textMatchRanges(text.text, query).length > 0,
    );
  const speakerOk = !chosen(criteria.speakers) || criteria.speakers!.includes(segment.speakerId);
  const recipientOk =
    !criteria.recipients?.length ||
    recipientKeys(segment).some((id) => criteria.recipients?.includes(id));
  const certaintyOk =
    !chosen(criteria.certainty) ||
    [...segment.texts.values()].some(
      (text) =>
        texts.has(text.layerId) && criteria.certainty!.includes(text.certainty ?? 'unmarked'),
    );
  const noted = chosen(criteria.notes) ? hasNote(segment, input.notes, texts) : false;
  const noteOk =
    !chosen(criteria.notes) ||
    (criteria.notes!.includes('present') && noted) ||
    (criteria.notes!.includes('absent') && !noted);
  return textOk && speakerOk && recipientOk && certaintyOk && noteOk;
}

function rowOf(
  segment: Segment,
  input: SegmentFilterInput,
  texts: ReadonlySet<string>,
  stale: boolean,
  layerById: ReadonlyMap<string, SegmentFilterLayer>,
  previewTexts: ReadonlySet<string> = texts,
): SegmentFilterRow {
  const ordered = [...segment.texts.values()].sort(
    (a, b) =>
      (layerById.get(a.layerId)?.sortOrder ?? 0) - (layerById.get(b.layerId)?.sortOrder ?? 0) ||
      a.layerId.localeCompare(b.layerId),
  );
  const layers = ordered.filter((text) => texts.has(text.layerId));
  const body = layers[0];
  const query = input.criteria.query.trim();
  const rangesOf = (text: LayerText) => (query === '' ? [] : textMatchRanges(text.text, query));
  const bodyRanges = body === undefined ? [] : rangesOf(body);
  return {
    unitId: segment.unitId,
    rootLayerId: segment.rootLayerId,
    trackLayerId: segment.trackLayerId,
    sortOrder: segment.sortOrder,
    startMs: segment.startMs,
    endMs: segment.endMs,
    speakerId: segment.speakerId,
    recipientIds: segment.recipientIds,
    audience: segment.audience,
    parentUnitId: segment.parentUnitId,
    bodyLayerId: body?.layerId ?? segment.rootLayerId,
    body: body?.text ?? '',
    bodyRanges,
    summaries: layers.slice(1).flatMap((text) => {
      const ranges = rangesOf(text);
      if (ranges.length === 0) return [];
      const layerName = layerById.get(text.layerId)?.name ?? '';
      return [
        {
          layerId: text.layerId,
          layerName,
          text: text.text,
          ranges,
          excerpt: textMatchExcerpt(text.text, ranges[0]!),
        },
      ];
    }),
    preview: ordered
      .filter((text) => previewTexts.has(text.layerId))
      .map((text) => ({
        layerId: text.layerId,
        layerName: layerById.get(text.layerId)?.name ?? '',
        text: text.text,
        ranges: rangesOf(text),
        certainty: text.certainty,
      })),
    noteTexts: noteTexts(segment, input, previewTexts),
    stale,
  };
}

function noteTexts(
  segment: Segment,
  input: SegmentFilterInput,
  texts: ReadonlySet<string>,
): string[] {
  const textIds = new Set(
    [...segment.texts.values()].flatMap((text) =>
      texts.has(text.layerId) && text.textId !== null ? [text.textId] : [],
    ),
  );
  return input.notes.flatMap((note) => {
    if (note.attachment === 'detached' || !note.text) return [];
    const hit =
      (note.anchorKind === 'unit' && note.unitId === segment.unitId) ||
      (note.anchorKind === 'unit_text' && note.unitTextId !== null && textIds.has(note.unitTextId));
    return hit ? [note.text] : [];
  });
}

// Resolve before filtering so a descendant still counts toward its root when the parent is hidden.
function countingIdentity(units: readonly CountUnit[], people: boolean) {
  if (!people || !featureFlags.desktopInterlocutorsEnabled) return (id: string) => id;
  const parents = new Map(units.map((unit) => [unit.id, unit.parentUnitId]));
  const roots = new Map<string, string>();
  return (id: string) => {
    let current = id;
    const path = new Set<string>();
    while (!roots.has(current) && !path.has(current)) {
      path.add(current);
      const parent = parents.get(current);
      if (parent == null) break;
      current = parent;
    }
    const root = roots.get(current) ?? current;
    for (const member of path) roots.set(member, root);
    return root;
  };
}

function grouped(
  rows: readonly SegmentFilterRow[],
  input: SegmentFilterInput,
  mainOnly: boolean,
  count: (rows: readonly SegmentFilterRow[]) => number,
): SegmentFilterGroup[] {
  const order = [...input.layers].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id),
  );
  const roots = [
    ...order.filter((layer) => layer.id === input.mainLayerId),
    ...order.filter((layer) => layer.id !== input.mainLayerId && layer.hostLayerId === null),
  ];
  const groups = roots.flatMap((root) => {
    const members = rows
      .filter((row) => row.rootLayerId === root.id)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.unitId.localeCompare(b.unitId));
    return members.length === 0
      ? []
      : [
          {
            rootLayerId: root.id,
            name: root.name,
            showHeader: false,
            count: count(members.filter((row) => !row.stale)),
            rows: members,
          },
        ];
  });
  const header =
    !mainOnly && !(groups.length === 1 && groups[0]?.rootLayerId === input.mainLayerId);
  return groups.map((group) => ({ ...group, showHeader: header }));
}

export function filterSegments(input: SegmentFilterInput): SegmentFilterResult {
  const layers = new Map(input.layers.map((layer) => [layer.id, layer]));
  const active = segmentCriteriaActive(input.criteria);
  const scope = scopeOf(input, layers);
  const all = segmentsOf(input, scope.roots, scope.texts, layers).filter(
    (segment) => active || segment.texts.has(input.mainLayerId),
  );
  const matched = all.filter((segment) => !active || matches(segment, input, scope.texts));
  const matchedIds = new Set(matched.map((segment) => segment.unitId));
  const frozenIds = active ? input.snapshot : undefined;
  const frozen = frozenIds === undefined ? undefined : new Set(frozenIds);
  const listed =
    frozen === undefined ? matched : all.filter((segment) => frozen.has(segment.unitId));
  const staleIds = listed
    .filter((segment) => !matchedIds.has(segment.unitId))
    .map((segment) => segment.unitId);
  const stale = new Set(staleIds);
  const visibleTexts = active ? scope.texts : new Set([input.mainLayerId]);
  let groups: SegmentFilterGroup[] | undefined;
  const hits = listed.filter((segment) => matchedIds.has(segment.unitId));
  const byPerson = chosen(input.criteria.speakers) || chosen(input.criteria.recipients);
  const identity = countingIdentity(input.units, byPerson);
  const count = (items: readonly { unitId: string }[]) =>
    byPerson ? new Set(items.map((item) => identity(item.unitId))).size : items.length;
  const mainCount = all.filter((segment) => segment.trackLayerId === input.mainLayerId).length;
  const hitCount = active ? count(hits) : mainCount;
  const ids = (source: Iterable<string>) => [...new Set(source)].sort();
  return {
    active,
    // Folded side panes only need counts. Materialize previews once per filter snapshot.
    get groups() {
      if (groups) return groups;
      const rows = listed.map((segment) =>
        rowOf(segment, input, visibleTexts, stale.has(segment.unitId), layers, scope.texts),
      );
      groups = grouped(rows, input, !active, count);
      return groups;
    },
    hitCount,
    totalCount: active ? count(all) : mainCount,
    titleCount: hitCount,
    showRatio: active,
    matchedUnitIds: ids(hits.map((segment) => segment.unitId)),
    shownUnitIds: active ? ids(listed.map((segment) => segment.unitId)) : null,
    staleUnitIds: ids(staleIds),
  };
}

/**
 * One explicitly chosen root keeps only that layer, even after locating makes it current.
 * An all-layer search or a multi-layer selection leaves unmatched tracks in place.
 */
export function visibleSegmentLayerIds(input: {
  layers: readonly SegmentFilterLayer[];
  criteriaLayers: readonly string[] | null;
}): ReadonlySet<string> | null {
  if (input.criteriaLayers?.length !== 1) return null;
  const layers = new Map(input.layers.map((layer) => [layer.id, layer]));
  const chosen = input.criteriaLayers.find((id) => {
    const layer = layers.get(id);
    return layer !== undefined && layer.contentType !== 'point' && rootOf(id, layers) === id;
  });
  return chosen === undefined ? null : new Set([chosen]);
}

/** One segment identity, even when the same unit is repeated on a dependent layer. */
type CountUnit = Pick<
  SegmentFilterUnit,
  'id' | 'ownerLayerId' | 'textLayerId' | 'speakerId' | 'recipientIds' | 'audience' | 'parentUnitId'
>;
interface CountInput {
  layers: readonly SegmentFilterLayer[];
  units: readonly CountUnit[];
}

export function speakerSegmentCounts(input: CountInput) {
  return countSegments(input, (unit) => [unit.speakerId]);
}

export function recipientSegmentCounts(input: CountInput) {
  return countSegments(input, recipientKeys);
}

function countSegments(
  input: CountInput,
  keys: (unit: CountUnit) => readonly (string | null)[],
): ReadonlyMap<string | null, number> {
  const layers = new Map(input.layers.map((layer) => [layer.id, layer]));
  const seen = new Map<string, CountUnit>();
  for (const unit of input.units) {
    if (
      layers.get(unit.ownerLayerId)?.contentType === 'point' ||
      layers.get(unit.textLayerId)?.contentType === 'point'
    )
      continue;
    if (unit.textLayerId !== unit.ownerLayerId && seen.has(unit.id)) continue;
    seen.set(unit.id, unit);
  }
  const identity = countingIdentity(input.units, true);
  const rootsByKey = new Map<string | null, Set<string>>();
  for (const unit of seen.values()) {
    const root = identity(unit.id);
    for (const key of keys(unit)) {
      const roots = rootsByKey.get(key) ?? new Set<string>();
      roots.add(root);
      rootsByKey.set(key, roots);
    }
  }
  return new Map([...rootsByKey].map(([key, roots]) => [key, roots.size]));
}

/** Keep the same unit id on every associated layer. `visibleLayerIds` drops every other track. */
export function projectSegmentTracks<T extends { id: string; units: readonly { id: string }[] }>(
  layers: readonly T[],
  shownUnitIds: ReadonlySet<string> | null,
  visibleLayerIds: ReadonlySet<string> | null = null,
): T[] {
  const visible =
    visibleLayerIds === null ? layers : layers.filter((layer) => visibleLayerIds.has(layer.id));
  if (shownUnitIds === null) return [...visible];
  return visible.map((layer) => ({
    ...layer,
    units: layer.units.filter((unit) => shownUnitIds.has(unit.id)),
  }));
}

function layerName(name: Record<string, string> | undefined, id: string): string {
  return name?.und ?? name?.zh ?? Object.values(name ?? {})[0] ?? id;
}

/** Unit and unit-text notes. Detached notes and other anchors are left out. */
export function segmentFilterNotes(notes: readonly ContentNote[]): SegmentFilterNote[] {
  return notes.flatMap((note) =>
    note.attachment === 'detached' ||
    (note.anchorKind !== 'unit' && note.anchorKind !== 'unit_text')
      ? []
      : [
          {
            anchorKind: note.anchorKind,
            unitId: note.unitId,
            unitTextId: note.unitTextId,
            attachment: note.attachment,
            text:
              note.content?.und ?? note.content?.zh ?? Object.values(note.content ?? {})[0] ?? '',
          },
        ],
  );
}

/** Read-model rows for one filter pass. */
export function segmentFilterModel(source: DesktopProjectRead, notes: readonly ContentNote[]) {
  return {
    mainLayerId:
      source.layerId ??
      source.layers.find(
        (layer) => layer.tierType === 'time-aligned' && layer.contentType === 'transcription',
      )?.id ??
      source.layers[0]?.id ??
      '',
    layers: source.layers.map((layer) => ({
      id: layer.id,
      name: layerName(layer.name, layer.id),
      sortOrder: layer.sortOrder,
      hostLayerId:
        source.links.find((link) => link.layerId === layer.id && link.isPreferred)?.hostLayerId ??
        source.links.find((link) => link.layerId === layer.id)?.hostLayerId ??
        null,
      contentType: layer.contentType,
    })),
    units: source.layers.flatMap((layer) =>
      layer.units.map((unit) => ({
        id: unit.id,
        ownerLayerId: unit.layerId,
        textLayerId: unit.textLayerId,
        speakerId: unit.speakerId,
        recipientIds: unit.recipientIds,
        audience: unit.audience,
        parentUnitId: unit.parentUnitId,
        text: unit.text,
        textId: unit.textId,
        selfCertainty: unit.selfCertainty ?? null,
        sortOrder: unit.sortOrder,
        startMs: unit.startMs,
        endMs: unit.endMs,
      })),
    ),
    notes: segmentFilterNotes(notes),
  };
}
