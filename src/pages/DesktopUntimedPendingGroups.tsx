import { usePendingWindow } from './usePendingWindow';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import type { Locale } from '../i18n';
import type { TranscriptionMetadata } from './desktopTranscriptionMetadataTypes';
import type { UntimedGroup } from './desktopUntimedGroups';
import type { DesktopPlaybackUnit } from './useDesktopTranscriptionMediaController';
import type { LayerCardRef, LayerRowLayer } from './DesktopTranscriptionLayerRows';
import { PendingRow } from './DesktopUntimedPendingRow';

/** One structural queue per time owner; associated content stays with its host unit. */
export function DesktopUntimedPendingGroups(props: {
  navigation?: import('./useDesktopTimelineNavigation').TimelineNavigation | undefined;
  locale: Locale;
  metadata?: TranscriptionMetadata | undefined;
  speakerName?: ((id: string | null) => string) | undefined;
  disabled?: boolean;
  layerId: string;
  groups: readonly UntimedGroup[];
  allUnits?: readonly { id: string }[];
  layers?: readonly LayerRowLayer[];
  selectedIds: readonly string[];
  editing?: LayerCardRef | null;
  draft: { unitId: string; text: string } | null;
  onPick: (
    unit: DesktopPlaybackUnit,
    event: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean },
  ) => void;
  onStartEdit?: (card: LayerCardRef, saved: string) => void;
  onStopEdit?: () => void;
  onEdit: (
    key: string,
    text: string,
    saved: string,
    native?: import('../desktop/nativeTextEdit').NativeTextEdit,
  ) => void;
  onCommit: () => void;
  onCompose: (value: boolean) => void;
  onNext?: ((layerId: string, id: string, text: string, saved: string) => void) | undefined;
  onAdd?: ((layerId: string, unitId: string) => void) | undefined;
  onAssign?: ((id: string) => void) | undefined;
  onMenu: (id: string, event: React.MouseEvent<HTMLElement>) => void;
  onRelatedMenu?: (card: LayerCardRef, name: string, event: React.MouseEvent<HTMLElement>) => void;
  audioTools?: (layerId: string, id: string) => ReactNode;
}) {
  const root = useRef<HTMLElement>(null);
  const units = props.groups.flatMap((group) => group.units);
  const all = props.allUnits ?? units;
  const primary = props.selectedIds[0];
  const entry = props.navigation?.pendingEntry;
  const { list, rows, track } = usePendingWindow(
    units,
    primary,
    props.editing?.unitId,
    entry?.layerId === props.layerId ? entry.unitId : undefined,
  );
  useEffect(() => {
    if (primary)
      root.current
        ?.querySelector(`[data-unit-id="${CSS.escape(primary)}"]`)
        ?.scrollIntoView({ block: 'nearest' });
  }, [primary]);
  const byId = new Map(units.map((unit) => [unit.id, unit]));
  const positions = new Map(all.map((unit, i) => [unit.id, i + 1]));
  const selected = new Set(props.selectedIds);
  const live = useRef({ props, byId });
  useLayoutEffect(() => {
    live.current = { props, byId };
  });
  return (
    <section
      ref={root}
      data-allow-native-scroll="true"
      className="desktop-tx-pending-group desktop-tx-alignment-list"
      data-layer-id={props.layerId}
    >
      <ol
        className="desktop-tx-alignment-list__rows"
        ref={list}
        style={track && { overflowAnchor: 'none' }}
        onFocusCapture={
          track &&
          ((event) => track(event.target.closest<HTMLElement>('li[data-unit-id]')?.dataset.unitId))
        }
        onBlurCapture={track && (() => track(undefined))}
      >
        {rows.map(({ unit, placement }) => (
          <PendingRow
            key={unit.id}
            placement={placement}
            live={live}
            props={props}
            unit={unit}
            position={positions.get(unit.id) ?? 0}
            selected={selected.has(unit.id)}
            speaker={props.speakerName?.(unit.speakerId ?? null)}
            form={props.metadata?.paint(unit.id, props.layerId)}
            navigation={props.navigation?.(props.layerId, unit.id)}
          />
        ))}
      </ol>
    </section>
  );
}
