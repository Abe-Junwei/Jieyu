import type Database from 'better-sqlite3';
import { filterSegments, type SegmentCertainty } from '../../utils/segmentFilter';
import { getManuscript } from './manuscripts';
import { listLayers, listLayerLinks } from './layers';
import { listUnits } from './units';
import { listContentNotes } from './notes';
import { InvalidReadScope } from './formalRead';
import { publicLabel } from './formalText';

export function formalSegments(db: InstanceType<typeof Database>, args: Record<string, string>) {
  const { manuscriptId, query = '', notes, certainty } = args;
  if (
    manuscriptId === undefined ||
    manuscriptId.trim() === '' ||
    getManuscript(db, manuscriptId)?.deletedAt !== null ||
    Object.entries(args).some(
      ([k, v]) =>
        ![
          'manuscriptId',
          'query',
          'layers',
          'speakers',
          'recipients',
          'certainty',
          'notes',
        ].includes(k) ||
        typeof v !== 'string' ||
        /[\0\uD800-\uDFFF]/u.test(v),
    ) ||
    (notes !== undefined && notes !== 'present' && notes !== 'absent') ||
    certainty
      ?.split(',')
      .some((v) => !['certain', 'uncertain', 'not_understood', 'unmarked'].includes(v)) === true
  )
    throw new InvalidReadScope();
  const layers = listLayers(db, manuscriptId);
  const active = new Set(layers.filter((l) => l.contentType !== 'point').map((l) => l.id));
  const selected = args.layers?.split(',') ?? null;
  if (selected?.some((id) => !active.has(id)) === true) throw new InvalidReadScope();
  const links = listLayerLinks(db, manuscriptId);
  if (
    links.some(
      (l) => !layers.some((x) => x.id === l.layerId) || !layers.some((x) => x.id === l.hostLayerId),
    )
  )
    throw new InvalidReadScope();
  const mainLayerId =
    layers.find((l) => l.tierType === 'time-aligned' && l.contentType === 'transcription')?.id ??
    layers[0]?.id ??
    '';
  const units = layers.flatMap((layer) =>
    listUnits(db, layer.id).map((unit) => {
      if (!active.has(unit.layerId) || unit.textLayerId !== layer.id) throw new InvalidReadScope();
      return {
        id: unit.id,
        ownerLayerId: unit.layerId,
        textLayerId: unit.textLayerId,
        speakerId: unit.speakerId,
        recipientIds: unit.recipientIds,
        audience: unit.audience,
        parentUnitId: unit.parentUnitId,
        text: publicLabel.test(unit.text) ? unit.text : '',
        textId: unit.textId,
        selfCertainty: unit.selfCertainty ?? null,
        sortOrder: unit.sortOrder,
        startMs: unit.startMs,
        endMs: unit.endMs,
      };
    }),
  );
  const people = (value?: string) =>
    value?.split(',').map((id) => (id === '@none' ? null : id)) ?? null;
  const result = filterSegments({
    mainLayerId,
    layers: layers.map((l) => ({
      id: l.id,
      name: '',
      contentType: l.contentType,
      sortOrder: l.sortOrder,
      hostLayerId:
        links.find((x) => x.layerId === l.id && x.isPreferred)?.hostLayerId ??
        links.find((x) => x.layerId === l.id)?.hostLayerId ??
        null,
    })),
    units,
    notes:
      notes !== undefined
        ? listContentNotes(db, { manuscriptId, attachment: 'active' }).flatMap(
            ({ anchorKind, unitId, unitTextId }) =>
              anchorKind === 'unit' || anchorKind === 'unit_text'
                ? [{ anchorKind, unitId, unitTextId }]
                : [],
          )
        : [],
    criteria: {
      layers: selected,
      query,
      speakers: people(args.speakers),
      recipients: people(args.recipients),
      certainty: (certainty?.split(',') as SegmentCertainty[] | undefined) ?? null,
      notes: notes !== undefined ? [notes] : null,
    },
  });
  const counts = { hitCount: result.hitCount, totalCount: result.totalCount };
  const rows = result.groups.flatMap((g) =>
    g.rows.map(({ unitId, rootLayerId, trackLayerId, bodyLayerId, startMs, endMs }) => ({
      unitId,
      rootLayerId,
      trackLayerId,
      bodyLayerId,
      startMs,
      endMs,
      ...counts,
    })),
  );
  return { rows, counts };
}
