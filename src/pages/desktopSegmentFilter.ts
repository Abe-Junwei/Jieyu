import type { ContentNote, DesktopProjectRead } from '../app/desktopProjectReadPageAccess';
import type { SegmentFilterNote } from '../utils/segmentFilter';
export * from '../utils/segmentFilter';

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
