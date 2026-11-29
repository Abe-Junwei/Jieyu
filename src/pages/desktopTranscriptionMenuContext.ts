import type { DictKey } from '../i18n';

/** Context targets keep the exact selection; incompatible targets never become a partial batch. */
export function contextTargetIds(unitId: string, selected: readonly string[]): string[] {
  return selected.includes(unitId) ? [...new Set(selected)] : [unitId];
}

export function isTextMenuLayer(
  layer: { contentType?: string; modality?: string } | undefined,
): boolean {
  return (
    layer !== undefined &&
    layer.modality !== 'audio' &&
    (layer.contentType === 'transcription' || layer.contentType === 'translation')
  );
}

/** A host owns its units; an associated layer must explicitly name a preferred host. */
export function preferredMenuHost<
  T extends { id: string; contentType?: string; tierType?: string },
>(
  layers: readonly T[],
  links: readonly { layerId: string; hostLayerId: string; isPreferred?: boolean }[],
  layerId: string | null,
): T | undefined {
  const valid = (layer: T | undefined) =>
    layer?.contentType === 'transcription' && layer.tierType === 'time-aligned';
  const own = layers.find((layer) => layer.id === layerId);
  if (valid(own)) return own;
  const preferred = links.find((link) => link.layerId === layerId && link.isPreferred === true);
  const host = layers.find((layer) => layer.id === preferred?.hostLayerId);
  return valid(host) ? host : undefined;
}

/** Known preview rejections explain how to proceed; unexpected errors retain the generic message. */
export function mergeMenuFailureKey(error: unknown): DictKey {
  const message = error instanceof Error ? error.message : '';
  if (message.includes('unit has a time draft'))
    return 'app.desktopTranscription.menuMergeTimeDraft';
  if (message.includes('child intervals overlap') || message.includes('child falls outside'))
    return 'app.desktopTranscription.menuMergeChildren';
  if (
    message.includes('same layer') ||
    message.includes('share a speaker') ||
    message.includes('share a parent')
  )
    return 'app.desktopTranscription.menuMixedScope';
  if (
    message.includes('adjacent') ||
    message.includes('sort order') ||
    message.includes('between the pair') ||
    message.includes('saved time')
  )
    return 'app.desktopTranscription.menuMergeUnavailable';
  return 'app.desktopTranscription.mergeFailed';
}
