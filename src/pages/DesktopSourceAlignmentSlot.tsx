import { useMemo } from 'react';
import { t, type Locale } from '../i18n';
import { DesktopSourceAlignmentBar } from './DesktopSourceAlignmentBar';
import { featureFlags } from '../ai/config/featureFlags';
import {
  projectSourceRead,
  projectUnitTimes,
  diagnoseAlignmentRow,
  manuscriptEndAudition,
  outsideAudioBandsOf,
} from './desktopSourceAlignment';
import type { useDesktopProjectReadController } from './useDesktopProjectReadController';
import { useDesktopSourceAlignment } from './useDesktopSourceAlignment';

type SourceAlign = ReturnType<typeof useDesktopSourceAlignment>;
type TimedUnit = { id: string; startTime: number; endTime: number; timed?: boolean };
type Playback = { duration: number; playRange: (start: number, end: number) => void };

/** Wave-band props that only exist while a source alignment is pending. */
export function useSourceAlignmentWaveProps(
  locale: Locale,
  sourceAlign: SourceAlign,
  layers: Parameters<typeof outsideAudioBandsOf>[0] | undefined,
  duration: number,
) {
  const { pending, gesture, undoBlocked } = sourceAlign;
  const outsideAudio = useMemo(() => {
    const bands = pending && layers ? outsideAudioBandsOf(layers, duration) : undefined;
    return bands
      ? { ...bands, label: t(locale, 'app.desktopTranscription.sourceAlignment.outsideAudio') }
      : undefined;
  }, [pending, layers, duration, locale]);
  return {
    ...(outsideAudio ? { outsideAudio } : {}),
    ...(pending
      ? {
          sourceAlign: {
            gesture,
            blockedReason: t(locale, 'app.desktopTranscription.sourceAlignment.timeLocked'),
            blockHistoryUndo: undoBlocked,
          },
        }
      : {}),
  };
}

export function DesktopSourceAlignmentSlot({
  locale,
  sourceAlign,
  units,
  selectedUnitId,
  playback,
}: {
  locale: Locale;
  sourceAlign: SourceAlign;
  units: readonly TimedUnit[];
  selectedUnitId: string | null | undefined;
  playback: Playback;
}) {
  const diagnosis = useMemo(
    () =>
      diagnoseAlignmentRow(sourceAlign.alignment, sourceAlign.displayOffsetMs, playback.duration),
    [sourceAlign.alignment, sourceAlign.displayOffsetMs, playback.duration],
  );
  if (!sourceAlign.pending) return null;
  return (
    <DesktopSourceAlignmentBar
      locale={locale}
      offsetMs={sourceAlign.displayOffsetMs}
      diagnosis={diagnosis}
      unsaved={sourceAlign.unsaved}
      saveFailed={sourceAlign.saveFailed}
      actionError={sourceAlign.actionError}
      recoveryOnly={sourceAlign.recoveryOnly}
      undoBlocked={sourceAlign.undoBlocked}
      canUndo={sourceAlign.canUndo}
      canComplete={diagnosis?.fits === true && !sourceAlign.recoveryOnly}
      onUndo={() => void sourceAlign.undo()}
      onRetry={sourceAlign.retry}
      onPlaySentence={() => {
        const unit = units.find((item) => item.id === selectedUnitId);
        if (!unit || unit.timed === false) return;
        playback.playRange(unit.startTime, unit.endTime);
      }}
      onPlayEnd={() => {
        const end = units.reduce(
          (max, unit) => (unit.timed === false ? max : Math.max(max, unit.endTime)),
          0,
        );
        const range = manuscriptEndAudition(end, playback.duration);
        if (range) playback.playRange(range.start, range.end);
      }}
      onCancel={() => sourceAlign.cancelAlignment()}
      onComplete={() => sourceAlign.completeAlignment()}
    />
  );
}

/** Owns the pending alignment and projects the formal read model and unit times through its offset. */
export function useProjectedSourceAlignment(input: {
  host: Parameters<typeof useDesktopSourceAlignment>[0]['host'];
  read: ReturnType<typeof useDesktopProjectReadController>;
  formalModel: ReturnType<typeof useDesktopProjectReadController>['model'];
}) {
  const { host, read, formalModel } = input;
  const sourceAlign = useDesktopSourceAlignment({
    enabled: featureFlags.desktopSourceAlignmentV1Enabled,
    sessionId: read.sessionId,
    manuscriptId: formalModel?.manuscriptId ?? null,
    host,
    refresh: () => read.refresh(),
    watch: read.model,
  });
  const offset = sourceAlign.displayOffsetMs;
  const viewModel = useMemo(() => projectSourceRead(formalModel, offset), [formalModel, offset]);
  const sourceUnits = useMemo(
    () => projectUnitTimes(read.model?.units, offset),
    [read.model?.units, offset],
  );
  return { sourceAlign, viewModel, sourceUnits };
}

export function hasUntimedLayerUnit(
  layers:
    | readonly {
        tierType: string;
        units: readonly { startMs: number | null; endMs: number | null }[];
      }[]
    | undefined,
) {
  return (layers ?? []).some(
    (layer) =>
      layer.tierType !== 'symbolic-association' &&
      layer.units.some((unit) => unit.startMs === null || unit.endMs === null),
  );
}
