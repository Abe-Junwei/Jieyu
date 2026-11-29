import { useDesktopTranscriptionSpeakerFilterController } from './useDesktopTranscriptionSpeakerFilterController';
import {
  playbackUnits,
  transcriptionSelectionScope,
  selectionRow,
} from './desktopTranscriptionSpeakerFilter';
import { contextTargetIds } from './desktopTranscriptionMenuContext';
import { featureFlags } from '../ai/config/featureFlags';
import { speakerMenuProps } from './desktopSpeakerLanes';
import { DesktopTranscriptionDraftConflictDialog } from './DesktopTranscriptionDraftConflictDialog';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { TimeRuler } from '../components/TimeRuler';
import { DesktopTranscriptionOralTools } from './DesktopTranscriptionOralTools';
import { RegionActionOverlay } from '../components/transcription/RegionActionOverlay';
import { IconTipButton } from '../components/ui/IconTip';
import { useRegisterAppSidePane } from '../contexts/AppSidePaneContext';
import { ToastProvider } from '../contexts/ToastContext';
import { readDesktopProjectHost } from '../desktop/projectReadHost';
import { useDesktopDraftGuard } from '../desktop/useDesktopDraftGuard';
import { layerTextStore, textKey } from './desktopTranscriptionTextKey';
import { t, useLocale } from '../i18n';
import { getWaveformDisplayHeights } from '../utils/waveformDisplayMode';
import { DesktopTranscriptionSidePane } from './DesktopTranscriptionSidePane';
import {
  DesktopPlaybackControls,
  DesktopZoomControls,
  formatManuscriptDuration,
} from './DesktopTranscriptionWorkspaceControls';
import { DesktopDraftLeaveDialog } from './DesktopDraftLeaveDialog';
import {
  DesktopTranscriptionWaveMenu,
  waveMenuUnitAt,
  type WaveMenuState,
} from './DesktopTranscriptionWaveMenu';
import { useDesktopTranscriptionSplitController } from './useDesktopTranscriptionSplitController';
import { mergeBody } from './desktopTranscriptionMerge';
import { useDesktopTranscriptionMergeController } from './useDesktopTranscriptionMergeController';
import { readDesktopCorpusLocate } from './desktopCorpusLocate';
import { useDesktopProjectReadController } from './useDesktopProjectReadController';
import {
  useDesktopTranscriptionSelectionController,
  type SelectionModifiers,
} from './useDesktopTranscriptionSelectionController';
import { getTranscriptionPlaybackClockSnapshot } from '../hooks/transcription/transcriptionPlaybackClock';
import { useDesktopLayerView } from './useDesktopLayerView';
import { useDesktopTranscriptionLayerController } from './useDesktopTranscriptionLayerController';
import { useDesktopTranscriptionLaneController } from './useDesktopTranscriptionLaneController';
import type { LayerListRequest } from './DesktopTranscriptionLayerList';
import type { LayerCommandId } from './desktopTranscriptionLayerCommands';
import { DesktopLayerDragReason } from './useDesktopTranscriptionLayerDragController';
import { useDesktopTranscriptionOralController } from './useDesktopTranscriptionOralController';
import { useDesktopTranscriptionPointController } from './useDesktopTranscriptionPointController';
import { DesktopOralLeaveDialog } from './DesktopOralLeaveDialog';
import {
  DesktopTranscriptionLane,
  type WaveCreate,
  type WaveSkip,
} from './DesktopTranscriptionLane';
import {
  useDesktopTranscriptionMediaController,
  type DesktopPlaybackUnit,
} from './useDesktopTranscriptionMediaController';
import '../styles/pages/desktop-transcription-workspace.css';
import '../styles/pages/transcription-waveform.css';

export { desktopSegmentFrame } from './desktopTranscriptionEdgeView';

export function DesktopTranscriptionWorkspacePage() {
  return (
    <ToastProvider>
      <DesktopTranscriptionWorkspace />
    </ToastProvider>
  );
}

function DesktopTranscriptionWorkspace() {
  const locale = useLocale();
  const filter = useDesktopTranscriptionSpeakerFilterController(readDesktopProjectHost());
  const host = filter.host;
  const tierRef = useRef<HTMLDivElement | null>(null);
  const textWheelRef = useRef<HTMLDivElement | null>(null);
  const waveHostRef = useRef<HTMLDivElement | null>(null);
  const waveCreateRef = useRef<WaveCreate | null>(null);
  const waveSkipRef = useRef<WaveSkip | null>(null);
  const waveDeleteRef = useRef<WaveSkip | null>(null);
  const [waveStage, setWaveStage] = useState<HTMLDivElement | null>(null);
  const [waveMenu, setWaveMenu] = useState<WaveMenuState | null>(null);
  const [searchParams] = useSearchParams();
  const locate = readDesktopCorpusLocate(searchParams);
  const read = useDesktopProjectReadController(
    host,
    true,
    locate === null ? null : { manuscriptId: locate.manuscriptId, layerId: locate.layerId },
  );
  const visible = filter.project(read.sessionId, read.model);
  const viewModel = visible.model;
  const layerView = useDesktopLayerView(read.model?.manuscriptId ?? null);
  const textStore = layerTextStore(read);
  const oralGate = useRef({
    holding: false,
    leave: (_go: () => void, _cancel?: () => void) => undefined as void,
  });
  const draft = useDesktopDraftGuard(textStore.save, textStore.store, oralGate);
  useEffect(() => {
    const stopFlush = host?.onTextClose?.(() => {
      const reportDraft = () => {
        void draft.flushForClose().then((result) => host.reportTextClose?.(result));
      };
      if (oralGate.current.holding) {
        oralGate.current.leave(reportDraft, () => host.reportTextClose?.('stay'));
        return;
      }
      reportDraft();
    });
    const stopDiscard = host?.onDiscardClose?.(() => {
      void draft.discard().then((ok) => host.reportTextClose?.(ok ? 'discarded' : 'unknown'));
    });
    return () => {
      stopFlush?.();
      stopDiscard?.();
    };
  }, [draft, host]);

  const sourceUnits = read.model?.units;
  const shownUnits = viewModel?.units;
  const units = useMemo(() => playbackUnits(shownUnits), [shownUnits]);
  const hasAudio = (read.model?.audioUrl ?? null) !== null;
  const selection = useDesktopTranscriptionSelectionController(
    locate?.unitId ?? null,
    transcriptionSelectionScope(read.sessionId, viewModel),
  );
  const selectPlaybackUnit = (unit: DesktopPlaybackUnit, event?: SelectionModifiers) => {
    const modifiers = event
      ? { metaKey: event.metaKey, ctrlKey: event.ctrlKey, shiftKey: event.shiftKey }
      : undefined;
    const row = selectionRow(unit.id, units, viewModel?.layers);
    if (unit.id === selection.selectedUnitId) {
      selection.selectUnit(unit, modifiers, row);
      return;
    }
    draft.leave(() => selection.selectUnit(unit, modifiers, row));
  };
  const selectPlaybackUnits = (picked: readonly DesktopPlaybackUnit[]) => {
    const [first] = picked;
    if (!first) return;
    draft.leave(() => selection.selectUnits(picked));
  };
  const selectPlaybackUnitRef = useRef(selectPlaybackUnit);
  selectPlaybackUnitRef.current = selectPlaybackUnit;
  const openWaveRegionMenu = useRef<(unitId: string, x: number, y: number) => void>(
    () => undefined,
  );
  const playback = useDesktopTranscriptionMediaController({
    mediaUrl: read.model?.audioUrl ?? null,
    units,
    selectedUnitId: selection.selectedUnitId,
    selectedUnitIds: selection.selectedUnitIds,
    tierContainerRef: tierRef,
    waveformWheelCaptureRootRef: waveHostRef,
    tierWheelCaptureRootRef: textWheelRef,
    onSelectUnit: (unitId, event) => {
      const unit = units.find((item) => item.id === unitId);
      if (unit) selectPlaybackUnit(unit, event);
    },
    onRegionContextMenu: (unitId, x, y) => openWaveRegionMenu.current(unitId, x, y),
  });
  openWaveRegionMenu.current = (unitId, x, y) => {
    if (playback.isPlaying) playback.togglePlayback();
    const time = playback.timeAtClientX(x);
    if (time !== null) {
      const unit = units.find((item) => item.id === unitId);
      if (unit)
        draft.leave(() =>
          setWaveMenu({
            x,
            y,
            time,
            unitId,
            unitIds: selection.contextUnit(unit),
            scopeKey: `${read.sessionId}/${read.model?.manuscriptId}/${read.model?.layerId}/${visible.revision}`,
          }),
        );
    }
  };
  useEffect(() => {
    if (waveMenu === null) return;
    if (
      waveMenu.scopeKey !==
        `${read.sessionId}/${read.model?.manuscriptId}/${read.model?.layerId}/${visible.revision}` ||
      (waveMenu.unitId !== null &&
        JSON.stringify(waveMenu.unitIds) !== JSON.stringify(selection.selectedUnitIds))
    )
      setWaveMenu(null);
  }, [
    waveMenu,
    visible.revision,
    read.sessionId,
    read.model?.manuscriptId,
    read.model?.layerId,
    selection.selectedUnitIds,
  ]);
  selection.seekToRef.current = playback.seekTo;
  const selectedUnit = units.find((unit) => unit.id === selection.selectedUnitId) ?? null;
  const textSync = useRef({
    syncSaved: draft.syncSaved,
    restore: draft.restore,
    read: read.readTextDraft,
  });
  textSync.current = {
    syncSaved: draft.syncSaved,
    restore: draft.restore,
    read: read.readTextDraft,
  };
  const textLayerId = read.model?.layerId ?? null;
  const merge = useDesktopTranscriptionMergeController({
    locale,
    sessionId: read.sessionId,
    units: sourceUnits ?? [],
    selectedUnitId: selection.selectedUnitId,
    selectedUnitIds: selection.selectedUnitIds,
    textLayerId,
    viewRevision: visible.revision,
    textLayerName: read.model?.layers.find((layer) => layer.id === textLayerId)?.name,
    textOf: (id) => mergeBody(textLayerId, id, draft.draft, sourceUnits, textKey),
    prepareText: draft.persistForStructure,
    onCommitted: draft.structureCommitted,
    desktopCall: host?.desktopCall,
    reload: () => read.refresh(),
  });
  const split = useDesktopTranscriptionSplitController({
    locale,
    sessionId: read.sessionId,
    textLayerId,
    viewRevision: visible.revision,
    units,
    draft: draft.draft,
    desktopCall: host?.desktopCall,
    playheadSec: getTranscriptionPlaybackClockSnapshot,
    selectedUnitIds: selection.selectedUnitIds,
    prepareText: draft.persistForStructure,
    onCommitted: draft.structureCommitted,
    reload: () => read.refresh(),
  });
  useEffect(() => {
    const id = selection.selectedUnitId;
    if (id === null || selectedUnit === null || textLayerId === null) return;
    const key = textKey(textLayerId, id);
    const saved = selectedUnit.text;
    textSync.current.syncSaved(key, saved);
    void textSync.current.read(id, textLayerId).then((row) => {
      if (row) textSync.current.restore({ ...row, unitId: key }, saved);
    });
  }, [selectedUnit, selection.selectedUnitId, textLayerId]);
  const waveHeights = getWaveformDisplayHeights(224, playback.waveformDisplayMode);

  const speakerCount = new Set(
    (sourceUnits ?? []).map((unit) => unit.speakerId).filter((id) => id !== null),
  ).size;
  const laneChrome = useDesktopTranscriptionLaneController({
    sessionId: read.sessionId,
    desktopCall: host?.desktopCall,
    manuscriptId: read.model?.manuscriptId ?? null,
    layers: read.model?.layers,
    selectedUnitId: selection.selectedUnitId,
    selectedUnitIds: selection.selectedUnitIds,
    filterIds: visible.ids,
    refresh: () => read.refresh(),
  });
  const layerActions = useDesktopTranscriptionLayerController({
    sessionId: read.sessionId,
    desktopCall: host?.desktopCall,
    manuscriptId: read.model?.manuscriptId ?? null,
    layers: read.model?.layers,
    links: read.model?.links,
    currentLayerId: read.model?.layerId ?? null,
    refresh: () => read.refresh(),
    onLayerMoved: (layerId, hostIds) => {
      layerView.reveal(hostIds);
      const manuscriptId = read.model?.manuscriptId;
      if (manuscriptId) read.selectManuscript(manuscriptId, layerId);
    },
  });
  const points = useDesktopTranscriptionPointController({
    locale,
    sessionId: read.sessionId,
    manuscriptId: read.model?.manuscriptId ?? null,
    desktopCall: host?.desktopCall,
    layers: viewModel?.layers,
    durationSec: playback.duration,
    playheadSec: () => getTranscriptionPlaybackClockSnapshot(),
    seekTo: playback.seekTo,
    clearUnitSelection: () => selection.clearSelection(),
    reload: () => read.refresh(),
  });
  const oral = useDesktopTranscriptionOralController({
    sessionId: read.sessionId,
    desktopCall: host?.desktopCall,
    audioLayerIds: (read.model?.layers ?? []).flatMap((layer) =>
      layer.modality === 'audio' ? [layer.id] : [],
    ),
    structureKey: (sourceUnits ?? []).map((unit) => unit.id).join('\n'),
    refresh: () => read.refresh(),
  });
  oralGate.current = { holding: oral.holding, leave: oral.leave };
  filter.leaveRef.current = (go) =>
    oral.leave(() =>
      draft.leave(() => {
        void points.commitLabel().then((ok) => {
          if (ok !== false) go();
        });
      }),
    );
  const [layerRequest, setLayerRequest] = useState<LayerListRequest | null>(null);
  const layerRequestNonce = useRef(0);
  const runLayerCommand = (layerId: string, command: LayerCommandId) => {
    if (command === 'up' || command === 'down') {
      layerActions.move(layerId, command);
      return;
    }
    if (command === 'attach') {
      layerActions.drag.attachToCurrent(layerId);
      return;
    }
    if (command === 'return') {
      layerActions.drag.returnToRoot(layerId);
      return;
    }
    layerRequestNonce.current += 1;
    const action = command;
    setLayerRequest({ nonce: layerRequestNonce.current, layerId, action });
  };
  const sideActions = useRef({ draft, read, selection, oral, laneChrome });
  sideActions.current = { draft, read, selection, oral, laneChrome };
  const playbackDuration = playback.duration;
  const readModel = read.model;
  const directoryMenu = filter.enabled ? laneChrome.menu : null;
  const selectedUnitId = selection.selectedUnitId;
  const canNewSpeaker = laneChrome.newSpeaker !== undefined;
  const manuscriptList = useMemo(() => {
    const directorySpeakers = directoryMenu ? [...directoryMenu.recent, ...directoryMenu.rest] : [];
    return (
      <DesktopTranscriptionSidePane
        locale={locale}
        model={readModel}
        units={units}
        durationLabel={
          hasAudio && playbackDuration > 0 ? formatManuscriptDuration(playbackDuration) : null
        }
        speakerDirectory={
          filter.enabled
            ? {
                locale,
                scopeKey: `${read.sessionId}/${readModel?.manuscriptId}`,
                speakers: directorySpeakers,
                units: readModel?.layers.flatMap((layer) => layer.units) ?? [],
                ids: visible.ids,
                onToggle: filter.toggle,
                onClear: filter.clear,
                onCreate:
                  selectedUnitId && canNewSpeaker
                    ? () => sideActions.current.laneChrome.newSpeaker?.(selectedUnitId)
                    : undefined,
              }
            : undefined
        }
        speakerCount={speakerCount}
        selectedUnitId={selectedUnitId}
        actions={layerActions}
        layerRequest={layerRequest}
        onOpen={(manuscriptId, layerId) =>
          sideActions.current.oral.leave(() =>
            sideActions.current.draft.leave(() => {
              if (layerId === undefined) sideActions.current.selection.clearSelection();
              if (layerId === undefined) sideActions.current.read.selectManuscript(manuscriptId);
              else sideActions.current.read.selectManuscript(manuscriptId, layerId);
            }),
          )
        }
        onSelectUnit={(unitId) => {
          const unit = units.find((item) => item.id === unitId);
          if (unit) selectPlaybackUnitRef.current(unit);
        }}
      />
    );
  }, [
    read.sessionId,
    canNewSpeaker,
    hasAudio,
    layerActions,
    layerRequest,
    locale,
    playbackDuration,
    readModel,
    selectedUnitId,
    speakerCount,
    directoryMenu,
    visible,
    filter.toggle,
    filter.clear,
    filter.enabled,
    units,
  ]);
  useRegisterAppSidePane({
    subtitle: '',
    content: manuscriptList,
    enabled: hasAudio || (read.model?.layers.length ?? 0) > 0,
  });

  if (host === null) return <Navigate to="/" replace />;

  return (
    <section
      className={`desktop-tx-workspace${layerView.headerFolded ? ' is-header-folded' : ''}${layerView.compact ? ' is-compact' : ''}${hasAudio ? '' : ' is-no-audio'}`}
      data-testid="desktop-transcription-workspace"
    >
      <div className="desktop-tx-workspace__body">
        <div className="desktop-tx-workspace__main">
          {read.error.length > 0 ? <p role="alert">{read.error}</p> : null}
          {hasAudio ? (
            <DesktopPlaybackControls
              locale={locale}
              playback={playback}
              compact={layerView.compact}
              onToggleCompact={layerView.toggleCompact}
            />
          ) : null}
          <div className="desktop-tx-stage">
            {hasAudio ? (
              <>
                <div className="desktop-tx-waveband">
                  <div className="desktop-tx-band-label">
                    {t(locale, 'transcription.wave.toolbar.displayMode.waveform')}
                  </div>
                  <div
                    ref={waveHostRef}
                    onPointerMoveCapture={(event) => {
                      const dock = event.currentTarget.querySelector('.desktop-tx-zoom-dock');
                      if (!dock) return;
                      const rect = dock.getBoundingClientRect();
                      dock.toggleAttribute(
                        'data-hovered',
                        event.clientX >= rect.left &&
                          event.clientX <= rect.right &&
                          event.clientY >= rect.top &&
                          event.clientY <= rect.bottom,
                      );
                    }}
                    onPointerLeave={(event) => {
                      event.currentTarget
                        .querySelector('.desktop-tx-zoom-dock')
                        ?.removeAttribute('data-hovered');
                    }}
                    className={`desktop-tx-wave-host desktop-tx-wave-host-${playback.waveformDisplayMode}`}
                    style={
                      {
                        '--desktop-wave-primary': `${waveHeights.waveformPrimaryHeight}px`,
                        '--desktop-wave-spec': `${waveHeights.spectrogramHeight}px`,
                      } as CSSProperties
                    }
                  >
                    <div
                      ref={setWaveStage}
                      className="desktop-tx-wave-stage"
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
                        const scroll =
                          playback.instanceRef.current?.getScroll() ?? playback.scrollLeftPx;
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
                        if (
                          event.target instanceof Element &&
                          event.target.closest('.desktop-tx-zoom-dock')
                        )
                          return;
                        event.preventDefault();
                        const time = playback.timeAtClientX(event.clientX);
                        if (time === null) return;
                        if (playback.isPlaying) playback.togglePlayback();
                        const unitId = waveMenuUnitAt(
                          units,
                          time,
                          event.target,
                          selection.selectedUnitId,
                        );
                        const unit = units.find((item) => item.id === unitId);
                        const unitIds = unit
                          ? contextTargetIds(unit.id, selection.selectedUnitIds)
                          : [];
                        if (unit && !selection.selectedUnitIds.includes(unit.id))
                          selection.contextUnit(unit);
                        setWaveMenu({
                          unitIds,
                          scopeKey: `${read.sessionId}/${read.model?.manuscriptId}/${read.model?.layerId}/${visible.revision}`,
                          x: event.clientX,
                          y: event.clientY,
                          time,
                          unitId: waveMenuUnitAt(
                            units,
                            time,
                            event.target,
                            selection.selectedUnitId,
                          ),
                        });
                      }}
                    >
                      <div
                        ref={playback.waveformRef}
                        className="desktop-tx-wave"
                        data-testid="desktop-waveform"
                      />
                      {playback.waveformDisplayMode !== 'spectrogram' &&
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
                    <div ref={playback.spectrogramRef} className="desktop-tx-spectrogram" />
                    {playback.fitPxPerSec > 0 ? (
                      <div className="desktop-tx-zoom-dock">
                        <DesktopZoomControls
                          locale={locale}
                          zoomPercent={playback.zoomPercent}
                          fitPxPerSec={playback.fitPxPerSec}
                          maxZoomPercent={playback.maxZoomPercent}
                          canFitSelection={selectedUnit !== null}
                          onFitAll={() => playback.zoomToPercent(100, 0.5, 'fit-all')}
                          onFitSelection={() => {
                            if (selectedUnit) {
                              playback.zoomToUnit(selectedUnit.startTime, selectedUnit.endTime);
                            }
                          }}
                          onZoomPercent={(percent) =>
                            playback.zoomToPercent(percent, 0.5, 'custom')
                          }
                        />
                      </div>
                    ) : null}
                  </div>
                </div>
                {playback.duration > 0 ? (
                  <div className="desktop-tx-ruler">
                    <IconTipButton
                      className="desktop-tx-header-fold"
                      label={t(
                        locale,
                        layerView.headerFolded
                          ? 'app.desktopTranscription.layerHeaderExpand'
                          : 'app.desktopTranscription.layerHeaderCollapse',
                      )}
                      aria-expanded={!layerView.headerFolded}
                      onClick={layerView.toggleHeader}
                    >
                      <span aria-hidden className="desktop-tx-header-fold__mark" />
                    </IconTipButton>
                    <TimeRuler
                      duration={playback.duration}
                      rulerView={
                        playback.rulerView && playback.rulerView.end > playback.rulerView.start
                          ? playback.rulerView
                          : { start: 0, end: playback.duration }
                      }
                      zoomPxPerSec={playback.zoomPxPerSec}
                      documentSpanSec={playback.duration}
                      isLaneHeaderCollapsed={false}
                      onToggleLaneHeader={() => undefined}
                      seekTo={playback.seekTo}
                      instanceRef={playback.instanceRef}
                      waveCanvasRef={playback.waveformRef}
                      tierContainerRef={tierRef}
                    />
                  </div>
                ) : null}
              </>
            ) : units.length === 0 ? (
              <div className="desktop-tx-no-audio" data-testid="desktop-no-audio">
                <h2>{t(locale, 'app.desktopTranscription.noAudioTitle')}</h2>
                <p>{t(locale, 'app.desktopTranscription.noAudioMessage')}</p>
                <button type="button" className="btn btn-primary" onClick={read.importRecording}>
                  {t(locale, 'app.desktopTranscription.importAudio')}
                </button>
              </div>
            ) : null}
            <DesktopLayerDragReason locale={locale} drag={layerActions.drag} />
            <div ref={textWheelRef} className="desktop-tx-tiers">
              <DesktopTranscriptionLane
                locale={locale}
                sessionId={read.sessionId}
                manuscriptId={read.model?.manuscriptId ?? null}
                layerId={read.model?.layerId ?? null}
                layers={viewModel?.layers}
                allLayers={read.model?.layers}
                viewRevision={visible.revision}
                filterActive={visible.ids !== null}
                links={read.model?.links}
                view={layerView}
                desktopCall={host?.desktopCall}
                sourceUnits={sourceUnits}
                units={units}
                hasAudio={hasAudio}
                duration={playback.duration}
                zoomPxPerSec={playback.zoomPxPerSec}
                selectedUnitId={selection.selectedUnitId}
                selectedUnitIds={selection.selectedUnitIds}
                bodyDraft={draft.draft}
                onEditBody={draft.edit}
                onComposeBody={draft.setComposing}
                onCommitBody={() =>
                  void (featureFlags.desktopTranscriptionBatchEditingEnabled &&
                  (waveMenu !== null || merge.dialog !== null)
                    ? draft.persistForStructure()
                    : draft.commit())
                }
                onPreserveBody={draft.persistForStructure}
                onSelectUnit={(unit, modifiers) => {
                  points.clearSelection();
                  selectPlaybackUnit(unit, modifiers);
                }}
                onSelectUnits={(picked) => {
                  points.clearSelection();
                  selectPlaybackUnits(picked);
                }}
                onClearSelection={() => {
                  points.clearSelection();
                  selection.clearSelection();
                }}
                onSeek={playback.seekTo}
                reload={() => read.refresh()}
                tierRef={tierRef}
                scrollLeftPx={playback.scrollLeftPx}
                waveCreateRef={waveCreateRef}
                waveCreateEnabled={!read.selectionPending}
                waveSkipRef={waveSkipRef}
                waveDeleteRef={waveDeleteRef}
                onSplit={(unitId, time) => split.ask(unitId, time ?? 'playhead')}
                splitDisabledReason={(unitId, time) => split.reason(unitId, time ?? 'playhead')}
                canMerge={merge.canMerge}
                onMerge={(unitId) => void merge.ask(unitId)}
                waveStage={waveStage}
                onWaveSegmentMenu={(unitId, x, y) => openWaveRegionMenu.current(unitId, x, y)}
                onLaneHeight={(layerId, height) => layerActions.setHeight(layerId, height)}
                onLayerStyle={(layerId, change) => layerActions.setStyle(layerId, change)}
                loadOrthographies={layerActions.orthographies}
                onSelectLayer={(layerId) => {
                  const manuscriptId = read.model?.manuscriptId;
                  const layer = read.model?.layers.find((item) => item.id === layerId);
                  if (
                    manuscriptId &&
                    layer?.contentType === 'transcription' &&
                    layer.tierType === 'time-aligned'
                  ) {
                    read.selectManuscript(manuscriptId, layerId);
                  }
                }}
                layerDrag={layerActions.drag}
                layerHosts
                onLayerCommand={runLayerCommand}
                onCreateLayer={layerActions.create}
                onCreatePair={layerActions.createPair}
                onCreateTranscription={() =>
                  layerActions.create(
                    'transcription',
                    t(locale, 'app.desktopTranscription.contextLayerTranscription'),
                  )
                }
                lanes={laneChrome}
                pointsApi={points}
                audioTools={(layerId, unitId) => (
                  <DesktopTranscriptionOralTools
                    oral={oral}
                    layerId={layerId}
                    unitId={unitId}
                    playing={playback.isPlaying}
                    togglePlayback={playback.togglePlayback}
                  />
                )}
                openAudioLayerId={oral.openLayerId}
                onLeave={(go) => oral.leave(() => draft.leave(go))}
                onOpenBody={(layerId, unitId, saved) => {
                  const key = textKey(layerId, unitId);
                  textSync.current.syncSaved(key, saved);
                  void textSync.current.read(unitId, layerId).then((row) => {
                    if (row) textSync.current.restore({ ...row, unitId: key }, saved);
                  });
                }}
              />
            </div>
          </div>
        </div>
      </div>

      <DesktopTranscriptionDraftConflictDialog
        locale={locale}
        conflict={draft.conflict}
        onDiscard={draft.discard}
        onResolve={draft.resolveConflict}
      />
      {split.dialog}
      {merge.dialog}
      {waveMenu === null ? null : (
        <DesktopTranscriptionWaveMenu
          locale={locale}
          menu={waveMenu}
          {...(waveMenu.unitId === null
            ? {}
            : speakerMenuProps(
                laneChrome,
                read.model?.layers,
                {
                  unitId: waveMenu.unitId,
                  ...(waveMenu.unitIds ? { unitIds: waveMenu.unitIds } : {}),
                },
                () => setWaveMenu(null),
              ))}
          units={units}
          selectedUnitIds={selection.selectedUnitIds}
          onClose={() => setWaveMenu(null)}
          onPlayFrom={(time) => {
            playback.seekTo(time);
            if (!playback.isPlaying) playback.togglePlayback();
          }}
          onToggleSkip={(unitId, skip) => waveSkipRef.current?.(unitId, skip, waveMenu.unitIds)}
          onDelete={(unitId) => waveDeleteRef.current?.(unitId, undefined, waveMenu.unitIds)}
          onSplit={(unitId, time) => split.ask(unitId, time)}
          splitDisabledReason={
            waveMenu.unitId === null ? undefined : split.reason(waveMenu.unitId, waveMenu.time)
          }
          canMerge={merge.canMerge}
          onMerge={(unitId) => void merge.ask(unitId)}
        />
      )}
      {laneChrome.dialog}
      {oral.ask ? (
        <DesktopOralLeaveDialog
          saving={oral.saving}
          onSave={() => oral.saveAndLeave()}
          onDiscard={() => oral.discardAndLeave()}
          onStay={() => oral.stay()}
        />
      ) : null}
      {draft.prompt === null ? null : (
        <DesktopDraftLeaveDialog
          failed={draft.prompt.failed}
          unknown={draft.unknown}
          saving={draft.saving}
          canRetry={draft.canRetry}
          onRetry={draft.retry}
          onDiscard={draft.discard}
          onStay={draft.stay}
        />
      )}
    </section>
  );
}
