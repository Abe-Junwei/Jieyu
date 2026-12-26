import { useSpeakerMenuSnapshot } from './useSpeakerMenuSnapshot';
import { contextTargetIds } from './desktopTranscriptionMenuContext';
import type { ComponentProps } from 'react';
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu';
import { transcriptionSpeakerMenuItem } from './desktopTranscriptionSpeakerMenuItem';
import type { DesktopTranscriptionEdgeChrome } from './DesktopTranscriptionEdgeChrome';
import { featureFlags } from '../ai/config/featureFlags';
import { segmentMenuTargets } from './desktopTranscriptionSegmentMenu';
import { t, tf, type Locale } from '../i18n';

export interface WaveMenuState {
  x: number;
  y: number;
  time: number;
  unitId: string | null;
  unitIds?: readonly string[];
  scopeKey?: string;
}

interface WaveMenuUnit {
  id: string;
  startTime: number;
  endTime: number;
  timed?: boolean;
  skipProcessing?: boolean;
  sourceRangeReviewRequired?: boolean;
}

/** The marked segment under the pointer, else the selected one at `time`, else the first there. */
export function waveMenuUnitAt(
  units: readonly WaveMenuUnit[],
  time: number,
  target: EventTarget,
  selectedUnitId: string | null,
): string | null {
  const marked =
    target instanceof Element
      ? target.closest('[data-wave-unit]')?.getAttribute('data-wave-unit')
      : null;
  if (marked && units.some((unit) => unit.timed !== false && unit.id === marked)) return marked;
  const hits = units.filter(
    (unit) => unit.timed !== false && time >= unit.startTime && time < unit.endTime,
  );
  return (hits.find((unit) => unit.id === selectedUnitId) ?? hits[0])?.id ?? null;
}

/** Waveform context menu: play from here, and skip or delete the segment under the pointer. */
export function DesktopTranscriptionWaveMenu(props: {
  locale: Locale;
  menu: WaveMenuState;
  units: readonly WaveMenuUnit[];
  selectedUnitIds?: readonly string[];
  onClose: () => void;
  onPlayFrom: (time: number) => void;
  onToggleSkip: (unitId: string, skip?: boolean) => void;
  onDelete: (unitId: string) => void;
  onSplit: (unitId: string, time: number) => void;
  canMerge: (unitId: string) => boolean;
  splitDisabledReason?: string | undefined;
  onMerge: (unitId: string) => void;
  onClearRangeReview?: ((unitId: string) => void) | undefined;
  metadataItems?: ContextMenuItem[] | undefined;
  speakers?: ComponentProps<typeof DesktopTranscriptionEdgeChrome>['speakers'];
}) {
  const { locale, menu } = props;
  const speakers = useSpeakerMenuSnapshot(menu, props.speakers);
  const unitId = menu.unitId;
  const targets =
    unitId === null
      ? []
      : segmentMenuTargets(
          unitId,
          menu.unitIds ?? props.selectedUnitIds ?? [],
          props.units.map((unit) => unit.id),
        );
  const count =
    unitId === null
      ? 0
      : contextTargetIds(unitId, menu.unitIds ?? props.selectedUnitIds ?? []).length;
  const invalid = unitId !== null && targets.length === 0;
  const unit = props.units.find((item) => item.id === unitId);
  const splitReason =
    props.splitDisabledReason ??
    (invalid
      ? t(locale, 'app.desktopTranscription.menuMixedScope')
      : count > 1
        ? t(locale, 'app.desktopTranscription.menuSingleOnly')
        : unit && (menu.time - unit.startTime < 0.01 || unit.endTime - menu.time < 0.01)
          ? t(locale, 'app.desktopTranscription.splitTooClose')
          : undefined);
  const items: ContextMenuItem[] = [
    {
      label: t(locale, 'transcription.ctxMenu.playFromHere'),
      onClick: () => props.onPlayFrom(menu.time),
    },
  ];
  if (unitId !== null) {
    const batch = featureFlags.desktopTranscriptionBatchEditingEnabled && count > 1;
    const skipped = (batch ? targets : [unitId]).every((id) =>
      props.units.some((unit) => unit.id === id && unit.skipProcessing === true),
    );
    items.push({
      label: batch
        ? tf(
            locale,
            skipped
              ? 'app.desktopTranscription.resumeSelected'
              : 'app.desktopTranscription.skipSelected',
            { count },
          )
        : t(
            locale,
            skipped ? 'transcription.wave.unskipProcessing' : 'transcription.wave.skipProcessing',
          ),
      disabled: invalid,
      disabledReason: invalid ? t(locale, 'app.desktopTranscription.menuMixedScope') : undefined,
      onClick: () => props.onToggleSkip(unitId, !skipped),
    });
    items.push(...(props.metadataItems ?? []));
    if (unit?.sourceRangeReviewRequired === true && props.onClearRangeReview) {
      items.push({
        label: t(locale, 'app.desktopTranscription.sourceAlignment.clearRangeReview'),
        onClick: () => props.onClearRangeReview?.(unitId),
      });
    }
    if (speakers)
      items.push(
        transcriptionSpeakerMenuItem(locale, {
          ...speakers,
          disabledReason: invalid
            ? t(locale, 'app.desktopTranscription.menuMixedScope')
            : undefined,
        }),
      );
    items.push(
      ...(!splitReason
        ? [
            {
              label: t(locale, 'app.desktopTranscription.splitSegment'),
              onClick: () => props.onSplit(unitId, menu.time),
              separatorBefore: true,
            },
          ]
        : []),
      {
        label: batch
          ? tf(locale, 'app.desktopTranscription.mergeSelected', { count })
          : t(locale, 'app.desktopTranscription.mergeNext'),
        disabled: invalid || !props.canMerge(unitId),
        disabledReason: invalid
          ? t(locale, 'app.desktopTranscription.menuMixedScope')
          : !props.canMerge(unitId)
            ? t(locale, 'app.desktopTranscription.menuMergeUnavailable')
            : undefined,
        shortcut: '⌘M',
        onClick: () => props.onMerge(unitId),
      },
      {
        danger: true,
        disabled: invalid,
        disabledReason: invalid ? t(locale, 'app.desktopTranscription.menuMixedScope') : undefined,
        label:
          count > 1
            ? tf(locale, 'app.desktopTranscription.deleteSelected', { count })
            : t(locale, 'app.desktopTranscription.deleteSegment'),
        onClick: () => props.onDelete(unitId),
        separatorBefore: true,
      },
    );
  }
  return (
    <ContextMenu
      x={menu.x}
      y={menu.y}
      items={items}
      onClose={props.onClose}
      testId="desktop-wave-menu"
      appearance="desktop-transcription"
    />
  );
}
