import type { Layer, LayerLink } from './layers';
import type { Manuscript } from './manuscripts';
import type { Point } from './points';
import type { Unit } from './units';

export interface DesktopProjectReadApi {
  listManuscripts(sessionId: string): Promise<Manuscript[]>;
  listLayers(sessionId: string, manuscriptId: string): Promise<Layer[]>;
  listLayerLinks(sessionId: string, manuscriptId: string): Promise<LayerLink[]>;
  listUnits(sessionId: string, layerId: string): Promise<Unit[]>;
  listPoints(sessionId: string, manuscriptId: string): Promise<Point[]>;
  mediaPlayUrl(sessionId: string, mediaId: string, manuscriptId?: string): Promise<string>;
}

export interface DesktopProjectLayerRead extends Layer {
  units: Unit[];
  points: Point[];
}

export interface DesktopProjectRead {
  manuscripts: Manuscript[];
  manuscriptId: string | null;
  layers: DesktopProjectLayerRead[];
  /** Explicit text-layer → host-layer links of the manuscript. */
  links: LayerLink[];
  layerId: string | null;
  audioUrl: string | null;
  /** Units of `layerId`. The whole manuscript, including parent links, is `layers`. */
  units: Unit[];
}

export async function loadDesktopProjectRead(
  api: DesktopProjectReadApi,
  sessionId: string,
  manuscriptId?: string,
  includeMedia = true,
  layerId?: string,
): Promise<DesktopProjectRead> {
  const manuscripts = await api.listManuscripts(sessionId);
  const selected =
    manuscriptId === undefined
      ? manuscripts[0]
      : manuscripts.find((item) => item.id === manuscriptId);
  if (manuscriptId !== undefined && selected === undefined) {
    throw new Error('manuscript is missing');
  }
  if (selected === undefined) {
    return {
      manuscripts,
      manuscriptId: null,
      layers: [],
      links: [],
      layerId: null,
      audioUrl: null,
      units: [],
    };
  }
  const listed = await api.listLayers(sessionId, selected.id);
  const points = await api.listPoints(sessionId, selected.id);
  const byLayer = new Map<string, Point[]>();
  for (const point of points) {
    const rows = byLayer.get(point.layerId);
    if (rows === undefined) byLayer.set(point.layerId, [point]);
    else rows.push(point);
  }
  const layers = await Promise.all(
    listed.map(async (item) => ({
      ...item,
      units: await api.listUnits(sessionId, item.id),
      points: byLayer.get(item.id) ?? [],
    })),
  );
  const links = (await api.listLayerLinks(sessionId, selected.id)) ?? [];
  const layer =
    layers.find((item) => item.id === layerId) ??
    layers.find((item) => item.isDefault === true) ??
    layers.find((item) => item.tierType === 'time-aligned' && item.contentType === 'transcription');
  let audioUrl: string | null = null;
  if (includeMedia && selected.mediaId !== null) {
    try {
      audioUrl = await api.mediaPlayUrl(sessionId, selected.mediaId, selected.id);
    } catch (error) {
      // JYT preserves recording references without embedding their media files.
      if (!(error instanceof Error) || !error.message.endsWith('media file is missing'))
        throw error;
    }
  }
  return {
    manuscripts,
    manuscriptId: selected.id,
    layers,
    links,
    layerId: layer?.id ?? null,
    audioUrl,
    units: layer?.units ?? [],
  };
}
