import type { DesktopProjectRead } from '../app/desktopProjectReadPageAccess';

type ProjectLayer = DesktopProjectRead['layers'][number];
type ReadUnit = Pick<
  ProjectLayer['units'][number],
  'id' | 'layerId' | 'parentUnitId' | 'startMs' | 'endMs' | 'sortOrder' | 'textLayerId' | 'text'
> &
  Partial<Pick<ProjectLayer['units'][number], 'skipProcessing' | 'speakerId'>>;
type ReadLayer = Pick<ProjectLayer, 'id' | 'tierType' | 'contentType' | 'modality' | 'parentId'> & {
  units: readonly ReadUnit[];
};
type ReadLayers = {
  layers: readonly ReadLayer[];
  links: readonly Pick<DesktopProjectRead['links'][number], 'layerId' | 'hostLayerId'>[];
};

function byDocumentOrder(a: ReadUnit, b: ReadUnit): number {
  return a.sortOrder - b.sortOrder || a.id.localeCompare(b.id);
}

/** Only explicit host or parent relationships can make a layer a candidate. */
export function desktopTranslationLayers(model: ReadLayers, sourceLayerId: string): ReadLayer[] {
  return model.layers.filter(
    (layer) =>
      layer.id !== sourceLayerId &&
      layer.contentType === 'translation' &&
      layer.modality !== 'audio' &&
      ((layer.tierType !== 'symbolic-association' && layer.parentId === sourceLayerId) ||
        model.links.some(
          (link) => link.layerId === layer.id && link.hostLayerId === sourceLayerId,
        )),
  );
}

export function desktopSourceSpellings(model: ReadLayers, hostId: string) {
  return model.layers.filter(
    (layer) =>
      layer.modality !== 'audio' &&
      layer.contentType === 'transcription' &&
      layer.tierType === 'symbolic-association' &&
      model.links.some((link) => link.layerId === layer.id && link.hostLayerId === hostId),
  );
}

export function projectDesktopPairedReading(
  model: ReadLayers,
  sourceLayerId: string,
  translationLayerId: string | null,
  visibleSourceIds?: ReadonlySet<string>,
  sourceTextLayerId = sourceLayerId,
) {
  const source = model.layers.find((layer) => layer.id === sourceLayerId);
  if (!source || source.tierType !== 'time-aligned' || source.modality === 'audio') return [];
  const spelling = desktopSourceSpellings(model, source.id).find(
    (layer) => layer.id === sourceTextLayerId,
  );
  const spellingBodies = new Map(
    spelling?.units
      .filter((unit) => unit.layerId === source.id && unit.textLayerId === spelling.id)
      .map((unit) => [unit.id, unit.text]),
  );
  const translation = desktopTranslationLayers(model, source.id).find(
    (layer) => layer.id === translationLayerId,
  );
  const associated = translation?.tierType === 'symbolic-association';
  const translated = new Map<string, ReadUnit[]>();
  for (const unit of translation?.units ?? []) {
    const host = associated
      ? unit.layerId === source.id
        ? unit.id
        : null
      : unit.layerId === translation?.id
        ? unit.parentUnitId
        : null;
    if (host === null || unit.textLayerId !== translation?.id) continue;
    const matches = translated.get(host);
    if (matches) matches.push(unit);
    else translated.set(host, [unit]);
  }
  return source.units
    .filter(
      (unit) => unit.layerId === source.id && (!visibleSourceIds || visibleSourceIds.has(unit.id)),
    )
    .sort(byDocumentOrder)
    .map((unit) => {
      const matches = translated.get(unit.id);
      return {
        source: unit,
        sourceCell: spelling
          ? { layerId: spelling.id, unitId: unit.id, text: spellingBodies.get(unit.id) ?? '' }
          : { layerId: unit.textLayerId, unitId: unit.id, text: unit.text },
        startMs: unit.startMs,
        endMs: unit.endMs,
        translations:
          matches?.sort(byDocumentOrder).map((match) => ({
            layerId: match.textLayerId,
            unitId: match.id,
            text: match.text,
          })) ??
          (translation && associated
            ? [{ layerId: translation.id, unitId: unit.id, text: '' }]
            : []),
      };
    });
}
