import type { SegmentFilterPanelProps } from './DesktopTranscriptionSegmentFilter';
import type { Locale } from '../i18n';
import { DesktopTranscriptionContextColumn } from './DesktopTranscriptionContextColumn';
import type { LayerListRequest } from './DesktopTranscriptionLayerList';
import type { DesktopPlaybackUnit } from './useDesktopTranscriptionMediaController';
import type { useDesktopTranscriptionLayerController } from './useDesktopTranscriptionLayerController';

interface SideLayer {
  id: string;
  name: Record<string, string>;
  contentType: string;
  modality?: string | undefined;
  tierType?: string;
  parentId: string | null;
  sortOrder?: number;
  points?: readonly unknown[];
  units: readonly { layerId: string; textId: string | null; draftText?: string | null }[];
}

/** Shared layers expose their host's units even if no local text is stored. */
export function layerContentCount(layer: Pick<SideLayer, 'id' | 'units' | 'points'>) {
  return (
    (layer.points?.length ?? 0) +
    layer.units.filter(
      (unit) => unit.layerId === layer.id || unit.textId !== null || unit.draftText != null,
    ).length
  );
}

interface SideModel {
  manuscripts: readonly { id: string; title: Record<string, string> }[];
  manuscriptId: string | null;
  layerId: string | null;
  layers: readonly SideLayer[];
  links: readonly {
    layerId: string;
    hostLayerId: string;
    isPreferred: boolean;
    sortOrder: number;
    linkType?: 'direct' | 'free' | 'literal' | 'pedagogical';
  }[];
}

export function sideModel(model: SideModel | null) {
  if (!model) return null;
  return {
    manuscriptId: model.manuscriptId,
    layerId: model.layerId,
    manuscripts: model.manuscripts.map(({ id, title }) => ({ id, title })),
    layers: model.layers.map((layer) => ({
      id: layer.id,
      name: layer.name,
      contentType: layer.contentType,
      modality: layer.modality,
      tierType: layer.tierType,
      parentId: layer.parentId,
      ...(layer.sortOrder === undefined ? {} : { sortOrder: layer.sortOrder }),
      contentCount: layerContentCount(layer),
    })),
    links: model.links.map((link) => ({
      layerId: link.layerId,
      hostLayerId: link.hostLayerId,
      isPreferred: link.isPreferred,
      sortOrder: link.sortOrder,
      ...(link.linkType === undefined ? {} : { linkType: link.linkType }),
    })),
  };
}

/** Context column for one manuscript: the layer list calls the layer controller. */
export function DesktopTranscriptionSidePane(props: {
  locale: Locale;
  segmentFilter?: Omit<
    SegmentFilterPanelProps,
    'locale' | 'layers' | 'links' | 'mainLayerId' | 'onExpand'
  >;
  model: ReturnType<typeof sideModel>;
  progress: { total: number; timed: number };
  units: readonly DesktopPlaybackUnit[];
  durationLabel: string | null;
  selectionPanel?: React.ReactNode;
  selectionCount?: number | undefined;
  selectedUnitId: string | null;
  actions: ReturnType<typeof useDesktopTranscriptionLayerController>;
  layerRequest?: LayerListRequest | null;
  onOpen: (manuscriptId: string, layerId?: string) => void;
  onSelectUnit: (unitId: string, layerId?: string) => void;
  onDetachRecording?: (() => void) | undefined;
}) {
  const model = props.model;
  return (
    <DesktopTranscriptionContextColumn
      locale={props.locale}
      {...(props.segmentFilter === undefined ? {} : { segmentFilter: props.segmentFilter })}
      manuscripts={model?.manuscripts ?? []}
      manuscriptId={model?.manuscriptId ?? null}
      layerId={model?.layerId ?? null}
      layers={model?.layers ?? []}
      links={model?.links ?? []}
      progress={props.progress}
      layerError={props.actions.error}
      onRenameLayer={(layerId, name) => props.actions.rename(layerId, name)}
      onMoveLayer={(layerId, direction) => props.actions.move(layerId, direction)}
      onDeleteLayer={(layerId, mode, targetLayerId) =>
        props.actions.remove(layerId, mode, targetLayerId)
      }
      onPreviewHosts={(input) => props.actions.previewHosts(input)}
      onSetHosts={(input) => props.actions.setHosts(input)}
      drag={props.actions.drag}
      {...(props.layerRequest === undefined ? {} : { layerRequest: props.layerRequest })}
      onClearLayerError={props.actions.clearError}
      onSelectLayer={(layerId) => {
        if (model?.manuscriptId) props.onOpen(model.manuscriptId, layerId);
      }}
      units={props.units}
      durationLabel={props.durationLabel}
      selectionPanel={props.selectionPanel}
      selectionCount={props.selectionCount}
      selectedUnitId={props.selectedUnitId}
      onSelectManuscript={(manuscriptId) => props.onOpen(manuscriptId)}
      onSelectUnit={props.onSelectUnit}
      {...(props.onDetachRecording ? { onDetachRecording: props.onDetachRecording } : {})}
    />
  );
}
