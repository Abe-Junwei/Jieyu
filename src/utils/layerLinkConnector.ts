import type { LayerDocType, LayerLinkDocType } from '../db/types';
import { buildLayerBundles } from '../services/LayerOrderingService';

type ConnectorHostLink = Pick<
  LayerLinkDocType,
  'layerId' | 'transcriptionLayerKey' | 'hostTranscriptionLayerId' | 'isPreferred'
>;

interface LayerLinkConnectorSegment {
  column: number;
  colorIndex: number;
  role: 'bundle-root' | 'bundle-child-middle' | 'bundle-child-end';
}

export interface LayerLinkConnectorLayout {
  maxColumns: number;
  segmentsByLayerId: Record<string, LayerLinkConnectorSegment[]>;
}

function pushSegment(
  segmentsByLayerId: Record<string, LayerLinkConnectorSegment[]>,
  layerId: string,
  segment: LayerLinkConnectorSegment,
): void {
  const existing = segmentsByLayerId[layerId] ?? [];
  if (
    existing.some(
      (item) =>
        item.column === segment.column &&
        item.role === segment.role &&
        item.colorIndex === segment.colorIndex,
    )
  ) {
    return;
  }
  existing.push(segment);
  segmentsByLayerId[layerId] = existing;
}

export function getLayerLinkConnectorColors(colorIndex: number): { base: string; active: string } {
  const index = Number.isInteger(colorIndex) && colorIndex >= 0 ? colorIndex % 6 : 0;
  return {
    base: `var(--timeline-link-color-${index})`,
    active: `var(--timeline-link-color-active-${index})`,
  };
}

export function buildLayerLinkConnectorLayout(
  allLayers: LayerDocType[],
  layerLinks: ReadonlyArray<ConnectorHostLink> = [],
): LayerLinkConnectorLayout {
  if (allLayers.length === 0) {
    return { maxColumns: 0, segmentsByLayerId: {} };
  }

  const segmentsByLayerId: Record<string, LayerLinkConnectorSegment[]> = {};
  const orderedBundles = buildLayerBundles(allLayers, layerLinks)
    .filter((bundle) => bundle.detached !== true)
    .map((bundle) => ({
      root: bundle.root,
      dependents: [...bundle.transcriptionDependents, ...bundle.translationDependents],
    }))
    .filter((bundle) => bundle.dependents.length > 0);

  orderedBundles.forEach((bundle, colorIndex) => {
    const column = colorIndex;
    pushSegment(segmentsByLayerId, bundle.root.id, {
      column,
      colorIndex,
      role: 'bundle-root',
    });

    bundle.dependents.forEach((layer, dependentIndex) => {
      pushSegment(segmentsByLayerId, layer.id, {
        column,
        colorIndex,
        role:
          dependentIndex === bundle.dependents.length - 1
            ? 'bundle-child-end'
            : 'bundle-child-middle',
      });
    });
  });

  return {
    maxColumns: orderedBundles.length,
    segmentsByLayerId,
  };
}

export function getLayerLinkStackWidth(maxColumns: number): number {
  if (maxColumns <= 0) return 0;
  return Math.max(18, maxColumns * 18);
}
