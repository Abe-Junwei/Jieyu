import { laneDuration } from './desktopTranscriptionEdgeView';
import { DesktopWaveLeftControls } from './DesktopWaveLeftControls';
import { useDesktopWavePreferences } from './DesktopWavePreferences';
import { DesktopWaveRulerCursor } from './DesktopWaveRulerCursor';
import { DesktopWaveformSamples } from './DesktopWaveformSamples';
import { DesktopSpectrogramTiles } from './DesktopSpectrogramTiles';
import {
  DesktopWaveformScrollMenu,
  DesktopWaveformScrollReturn,
} from './DesktopWaveformScrollControls';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { docSecRangeToContentPx } from '../utils/viewportFrameToScreenRange';
import { TimeRuler } from '../components/TimeRuler';
import { IconTipButton } from '../components/ui/IconTip';
import { bindAlignmentStage, type AlignmentBegin } from './desktopAlignmentDrag';
import { DesktopTranscriptionCreatePreview } from './DesktopTranscriptionCreatePreview';
import { useEffect, useRef, useCallback, useMemo, type CSSProperties, type RefObject } from 'react';
import { RegionActionOverlay } from '../components/transcription/RegionActionOverlay';
import { t, type Locale } from '../i18n';
import { getWaveformDisplayHeights } from '../utils/waveformDisplayMode';
import { contextTargetIds } from './desktopTranscriptionMenuContext';
import { DesktopWorkspaceZoom } from './DesktopTranscriptionWorkspaceControls';
import { waveMenuUnitAt, type WaveMenuState } from './DesktopTranscriptionWaveMenu';
import type { WaveCreate } from './DesktopTranscriptionLane';
import type {
  DesktopPlaybackUnit,
  useDesktopTranscriptionMediaController,
} from './useDesktopTranscriptionMediaController';
import type { useDesktopTranscriptionSelectionController } from './useDesktopTranscriptionSelectionController';

/** Waveform host and its gestures; the workspace retains selection and media ownership. */
export function DesktopTranscriptionWaveBand({
  locale,
  playback,
  units,
  selectedUnit,
  selection,
  waveHostRef,
  waveCreateRef,
  setWaveStage,
  onWaveMenu,
  scopeKey,
  alignment,
  outsideAudio,
  headerFolded,
  videoOnly = false,
  onToggleHeader,
  tierRef,
}: {
  locale: Locale;
  headerFolded: boolean;
  videoOnly?: boolean;
  onToggleHeader: (() => void) | undefined;
  tierRef: RefObject<HTMLDivElement | null>;
  playback: ReturnType<typeof useDesktopTranscriptionMediaController>;
  units: readonly DesktopPlaybackUnit[];
  selectedUnit: DesktopPlaybackUnit | null;
  selection: ReturnType<typeof useDesktopTranscriptionSelectionController>;
  waveHostRef: RefObject<HTMLDivElement | null>;
  waveCreateRef: RefObject<WaveCreate | null>;
  setWaveStage: (node: HTMLDivElement | null) => void;
  onWaveMenu: (menu: WaveMenuState) => void;
  scopeKey: string;
  alignment?: { begin: AlignmentBegin; range: { startMs: number; endMs: number } | null };
  outsideAudio?: { leadSec: number; tailSec: number; label: string };
}) {
  const { gain } = useDesktopWavePreferences();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const setStage = useCallback(
    (node: HTMLDivElement | null) => {
      stageRef.current = node;
      setWaveStage(node);
    },
    [setWaveStage],
  );
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !alignment) return;
    return bindAlignmentStage(stage, () => ({
      ready: playback.isReady,
      left: playback.waveformRef.current?.getBoundingClientRect().left ?? 0,
      scroll: playback.instanceRef.current?.getScroll() ?? playback.scrollLeftPx,
      zoom: playback.zoomPxPerSec,
      begin: alignment.begin,
    }));
  }, [alignment, playback]);
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    // Edge/body overlays are portals: native bubbling reaches the stage, React bubbling does not.
    const fit = (event: MouseEvent) => {
      if (!playback.isReady || !(event.target instanceof Element)) return;
      if (event.target.closest('button, input, .desktop-tx-wave-handle, .desktop-tx-wave-grip'))
        return;
      const time = playback.timeAtClientX(event.clientX);
      if (time === null) return;
      const id = waveMenuUnitAt(units, time, event.target, selection.selectedUnitId);
      if (id) playback.fitWaveUnit(id);
    };
    stage.addEventListener('dblclick', fit);
    return () => stage.removeEventListener('dblclick', fit);
  }, [playback, units, selection.selectedUnitId]);
  const showSamples = playback.zoomPxPerSec >= Math.max(80, playback.waveWidth / 28);
  const prepareSamples = playback.zoomPxPerSec >= Math.max(60, playback.waveWidth / 28);
  const waveformData =
    !videoOnly && prepareSamples ? playback.instanceRef.current?.getDecodedData?.() : null;
  const displayMode = videoOnly ? 'waveform' : playback.waveformDisplayMode;
  const decoded = playback.peakOverview ? null : waveformData;
  const amplitudePeak = useMemo(() => {
    let peak = 0;
    if (waveformData) {
      for (let channel = 0; channel < waveformData.numberOfChannels; channel++) {
        for (const sample of waveformData.getChannelData(channel)) {
          peak = Math.max(peak, Math.abs(sample));
        }
      }
    }
    return peak || 1;
  }, [waveformData]);
  const rulerDuration = playback.duration > 0 ? playback.duration : laneDuration(0, units);
  const waveHeights = getWaveformDisplayHeights(playback.waveformHeight, displayMode);
  return (
    <>
      <div className="desktop-tx-waveband">
        <DesktopWaveLeftControls
          locale={locale}
          folded={headerFolded}
          mode={playback.waveformDisplayMode}
          onChangeMode={playback.setWaveformDisplayMode}
          ready={playback.isReady}
          zoomPercent={playback.zoomPercent}
          zoom={
            <DesktopWorkspaceZoom
              locale={locale}
              zoom={playback}
              unit={selectedUnit}
              folded={headerFolded}
            />
          }
          scroll={
            <DesktopWaveformScrollMenu
              locale={locale}
              follow={playback.playbackScroll}
              ready={playback.isReady}
              hasAudio={playback.hasAudio}
              failed={Boolean(playback.loadError)}
              folded={headerFolded}
            />
          }
        />
        <div
          ref={waveHostRef}
          className={`desktop-tx-wave-host desktop-tx-wave-host-${displayMode}`}
          style={
            {
              '--desktop-wave-primary': `${waveHeights.waveformPrimaryHeight}px`,
              '--desktop-wave-spec': `${waveHeights.spectrogramHeight}px`,
            } as CSSProperties
          }
        >
          <div
            ref={setStage}
            className="desktop-tx-wave-stage"
            data-source-alignment-scope={outsideAudio ? '' : undefined}
            onPointerDown={(event) => {
              const wave = playback.waveformRef.current;
              const zoom = playback.zoomPxPerSec;
              if (
                !playback.isReady ||
                !(zoom > 0) ||
                !wave ||
                !(event.target instanceof Node) ||
                !wave.contains(event.target)
              )
                return;
              // Freeze scroll for the gesture. Live getScroll() grows if the drag
              // itself scrolls, and the new segment then covers the next gap.
              const left = wave.getBoundingClientRect().left;
              const scroll = playback.instanceRef.current?.getScroll() ?? playback.scrollLeftPx;
              waveCreateRef.current?.(
                event,
                (clientX) => ((clientX - left + scroll) / zoom) * 1000,
              );
            }}
            onContextMenu={(event) => {
              const wave = playback.waveformRef.current;
              if (
                !playback.isReady ||
                !wave ||
                !(event.target instanceof Node) ||
                !event.currentTarget.contains(event.target)
              )
                return;
              event.preventDefault();
              const time = playback.timeAtClientX(event.clientX);
              if (time === null) return;
              if (playback.isPlaying) playback.togglePlayback();
              const unitId = waveMenuUnitAt(units, time, event.target, selection.selectedUnitId);
              const unit = units.find((item) => item.id === unitId);
              const unitIds = unit ? contextTargetIds(unit.id, selection.selectedUnitIds) : [];
              if (unit && !selection.selectedUnitIds.includes(unit.id)) selection.contextUnit(unit);
              onWaveMenu({
                unitIds,
                scopeKey: scopeKey,
                x: event.clientX,
                y: event.clientY,
                time,
                unitId: waveMenuUnitAt(units, time, event.target, selection.selectedUnitId),
              });
            }}
          >
            <div
              ref={playback.waveformRef}
              className="desktop-tx-wave"
              data-testid="desktop-waveform"
            />
            {outsideAudio && outsideAudio.leadSec > 0 && playback.scrollLeftPx <= 0 ? (
              <div
                className="desktop-tx-outside-audio"
                data-testid="source-alignment-outside-lead"
                style={{
                  left: 0,
                  // Time before zero has no pixels; pin a capped marker to the left edge instead.
                  width: Math.min(outsideAudio.leadSec * playback.zoomPxPerSec, 96),
                }}
              >
                {outsideAudio.label}
              </div>
            ) : null}
            {outsideAudio && outsideAudio.tailSec > 0 ? (
              <div
                className="desktop-tx-outside-audio"
                data-testid="source-alignment-outside-tail"
                style={{
                  left: playback.duration * playback.zoomPxPerSec - playback.scrollLeftPx,
                  width: outsideAudio.tailSec * playback.zoomPxPerSec,
                }}
              >
                {outsideAudio.label}
              </div>
            ) : null}
            {!videoOnly &&
              (playback.spectrumMediaUrl || decoded) &&
              playback.waveformDisplayMode !== 'spectrogram' &&
              playback.isReady &&
              playback.waveWidth > 0 &&
              prepareSamples && (
                <DesktopWaveformSamples
                  key={playback.spectrumMediaUrl ?? 'decoded'}
                  mediaUrl={playback.spectrumMediaUrl}
                  decoded={decoded ?? null}
                  amplitudePeak={amplitudePeak / gain}
                  display={showSamples}
                  scroll={playback.scrollLeftPx}
                  pixelsPerSecond={playback.zoomPxPerSec}
                  width={playback.waveWidth}
                  height={waveHeights.waveformPrimaryHeight}
                  duration={playback.duration}
                />
              )}
            {alignment?.range ? (
              <DesktopTranscriptionCreatePreview
                className="desktop-tx-alignment-preview"
                style={{
                  left:
                    (alignment.range.startMs / 1000) * playback.zoomPxPerSec -
                    playback.scrollLeftPx,
                  width:
                    ((alignment.range.endMs - alignment.range.startMs) / 1000) *
                    playback.zoomPxPerSec,
                  top: 0,
                  bottom: 0,
                }}
              />
            ) : null}
            {!playback.scopedControls &&
            playback.waveformDisplayMode !== 'spectrogram' &&
            selectedUnit?.timed !== false &&
            selectedUnit &&
            playback.isReady &&
            playback.duration > 0 &&
            playback.zoomPxPerSec > 0 ? (
              <RegionActionOverlay
                unitStartTime={selectedUnit.startTime}
                unitEndTime={selectedUnit.endTime}
                viewportFrame={{
                  pxPerDocSec: playback.zoomPxPerSec,
                  scrollLeftPx: playback.scrollLeftPx,
                }}
                waveAreaWidth={playback.waveWidth}
                isPlaying={playback.isPlaying}
                segmentPlaybackRate={playback.playbackRate}
                segmentLoopPlayback={playback.loop}
                skipProcessing={selectedUnit.skipProcessing === true}
                onPlaybackRateChange={playback.setPlaybackRate}
                onToggleLoop={() => playback.setLoop(!playback.loop)}
                onTogglePlay={() =>
                  playback.isPlaying ? playback.togglePlayback() : playback.playSegment()
                }
              />
            ) : null}
          </div>
          <div ref={playback.spectrogramRef} className="desktop-tx-spectrogram">
            {!videoOnly &&
              playback.spectrumMediaUrl &&
              playback.waveformDisplayMode !== 'waveform' &&
              playback.duration > 0 &&
              playback.waveWidth > 0 &&
              playback.zoomPxPerSec > 0 && (
                <DesktopSpectrogramTiles
                  key={playback.spectrumMediaUrl}
                  mediaUrl={playback.spectrumMediaUrl}
                  locale={locale}
                  duration={playback.duration}
                  pixelsPerSecond={playback.zoomPxPerSec}
                  scroll={playback.scrollLeftPx}
                  width={playback.waveWidth}
                />
              )}
          </div>
          {!playback.isReady && !videoOnly && (
            <div className="desktop-tx-wave-status">
              {t(
                locale,
                playback.loadError ? 'app.waveformScroll.failed' : 'app.waveformScroll.loading',
              )}
            </div>
          )}
          {playback.scopedControls && playback.isReady && selectedUnit && (
            <DesktopRangeControls locale={locale} playback={playback} />
          )}
          <DesktopWaveformScrollReturn
            locale={locale}
            follow={playback.playbackScroll}
            ready={playback.isReady}
          />
        </div>
      </div>
      <div className="desktop-tx-ruler">
        {onToggleHeader ? (
          <IconTipButton
            className="desktop-tx-header-fold"
            label={t(
              locale,
              headerFolded
                ? 'app.desktopTranscription.layerHeaderExpand'
                : 'app.desktopTranscription.layerHeaderCollapse',
            )}
            aria-expanded={!headerFolded}
            onClick={onToggleHeader}
          >
            <JieyuIcon
              name={headerFolded ? 'PanelLeftOpen' : 'PanelLeftClose'}
              aria-hidden
              className={JIEYU_ICON_INLINE}
            />
          </IconTipButton>
        ) : null}
        <TimeRuler
          viewportWidth={playback.waveWidth}
          duration={rulerDuration}
          disabled={!playback.isReady}
          waveformCursor={<DesktopWaveRulerCursor wave={playback.waveformRef} />}
          rulerView={
            playback.duration > 0 &&
            playback.rulerView &&
            playback.rulerView.end > playback.rulerView.start
              ? playback.rulerView
              : { start: 0, end: rulerDuration }
          }
          zoomPxPerSec={playback.zoomPxPerSec}
          documentSpanSec={rulerDuration}
          isLaneHeaderCollapsed={false}
          onToggleLaneHeader={() => undefined}
          onViewportBrowse={playback.playbackScroll?.suspend}
          seekTo={playback.seekTo}
          instanceRef={playback.instanceRef}
          waveCanvasRef={playback.waveformRef}
          tierContainerRef={tierRef}
        />
      </div>
    </>
  );
}

function DesktopRangeControls({
  locale,
  playback,
}: {
  locale: Locale;
  playback: ReturnType<typeof useDesktopTranscriptionMediaController>;
}) {
  const range = playback.selectionRange;
  const spectrum = playback.waveformDisplayMode === 'spectrogram';
  const geometry =
    range &&
    docSecRangeToContentPx(range.start, range.end, {
      pxPerDocSec: playback.zoomPxPerSec,
      scrollLeftPx: playback.scrollLeftPx,
    });
  if (geometry && (geometry.leftPx > playback.waveWidth || geometry.leftPx + geometry.widthPx < 0))
    return null;
  const left = !geometry
    ? 12
    : Math.max(4, Math.min(playback.waveWidth - 80, geometry.leftPx + geometry.widthPx / 2 - 38));
  const audition = Boolean(
    range &&
    playback.isPlaying &&
    playback.auditionRange?.start === range.start &&
    playback.auditionRange.end === range.end,
  );
  const looping = playback.rangeMode === 'loop';
  const invalid = t(locale, 'app.desktopTranscription.rangeInvalid');
  return (
    <div
      className={`desktop-tx-range-controls${spectrum ? ' is-spectrum' : ''}`}
      style={{ '--range-controls-left': `${left}px` } as CSSProperties}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <IconTipButton
        className="desktop-tx-icon"
        aria-disabled={!range}
        label={
          range
            ? t(
                locale,
                audition
                  ? 'app.desktopTranscription.rangePause'
                  : 'app.desktopTranscription.rangePlay',
              )
            : invalid
        }
        onClick={() => {
          if (range) (audition ? playback.endRange : playback.playSegment)();
        }}
      >
        <JieyuIcon name={audition ? 'Pause' : 'Play'} aria-hidden className={JIEYU_ICON_INLINE} />
      </IconTipButton>
      <IconTipButton
        className="desktop-tx-icon"
        aria-disabled={!range}
        aria-pressed={looping}
        label={
          range
            ? t(
                locale,
                looping
                  ? 'app.desktopTranscription.rangeLoopOff'
                  : 'app.desktopTranscription.rangeLoopOn',
              )
            : invalid
        }
        onClick={playback.toggleRangeLoop}
      >
        <JieyuIcon name="Repeat" aria-hidden className={JIEYU_ICON_INLINE} />
      </IconTipButton>
    </div>
  );
}
