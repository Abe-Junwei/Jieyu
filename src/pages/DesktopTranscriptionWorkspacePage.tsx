import { fitWaveformUnit, selectPlaybackUnitsAfterLeave } from './desktopWaveformFit';
import { DesktopWavePreferences } from './DesktopWavePreferences';
import { DesktopTranscriptionStatusProvider } from '../components/transcription/DesktopTranscriptionStatusBar';
import { DesktopPairedReading } from './DesktopPairedReading';
import { DesktopRailSubnav } from './DesktopRailSubnav';
import { desktopManuscriptWorkflow } from './desktopUntimedCommandContext';
import { useDesktopRecordingAttach } from './useDesktopRecordingAttach';
import { useDesktopUntimedCommands } from './useDesktopUntimedCommands';
import { DesktopTranscriptionWaveBand } from './DesktopTranscriptionWaveBand';
import { segmentFilterBindings, structureFilter } from './DesktopTranscriptionSegmentFilter';
import { useDesktopSegmentFilterController } from './useDesktopSegmentFilterController';
import {
  playbackUnits,
  layerPlaybackUnits,
  transcriptionSelectionScope,
  selectionRow,
} from './desktopTranscriptionSpeakerFilter';
import { featureFlags } from '../ai/config/featureFlags';
import { speakerMenuProps } from './desktopSpeakerLanes';
import { DesktopTranscriptionFeedback } from './DesktopTranscriptionFeedback';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { DesktopTranscriptionOralTools } from './DesktopTranscriptionOralTools';
import { useRegisterAppSidePane } from '../contexts/AppSidePaneContext';
import { ToastProvider } from '../contexts/ToastContext';
import { readDesktopProjectHost } from '../desktop/projectReadHost';
import { useDesktopWorkspaceTextDraft } from './useDesktopWorkspaceTextDraft';
import { textKey } from './desktopTranscriptionTextKey';
import { t, useLocale } from '../i18n';
import { DesktopNoAudioState } from './DesktopNoAudioState';
import { DesktopTranscriptionSidePane } from './DesktopTranscriptionSidePane';
import { DesktopPlaybackControls, formatManuscriptDuration } from './DesktopTranscriptionWorkspaceControls';
import { DesktopTranscriptionWaveMenu, type WaveMenuState } from './DesktopTranscriptionWaveMenu';
import { useDesktopTranscriptionSplitController } from './useDesktopTranscriptionSplitController';
import { mergeBody } from './desktopTranscriptionMerge';
import { useTranscriptionTiming } from './DesktopTranscriptionAssignTimeDialog';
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
import { DesktopTranscriptionLane, type WaveCreate, type WaveSkip } from './DesktopTranscriptionLane';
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
      <DesktopTranscriptionStatusProvider>
        <DesktopWavePreferences><DesktopTranscriptionWorkspace /></DesktopWavePreferences>
      </DesktopTranscriptionStatusProvider>
    </ToastProvider>
  );
}
function DesktopTranscriptionWorkspace() {
  const [paired, setPaired] = useState(false);
  const [followHost, setFollowHost] = useState<HTMLSpanElement | null>(null), [pairedStatusHost, setPairedStatusHost] = useState<HTMLDivElement | null>(null);
  const locale = useLocale();
  const filter = useDesktopSegmentFilterController(readDesktopProjectHost());
  const host = filter.host;
  const tierRef = useRef<HTMLDivElement | null>(null);
  const textWheelRef = useRef<HTMLDivElement | null>(null);
  const segmentMenuRef = useRef<NonNullable<React.ComponentProps<typeof DesktopTranscriptionLane>['segmentMenuRef']>['current']>(null);
  const waveHostRef = useRef<HTMLDivElement | null>(null);
  const waveCreateRef = useRef<WaveCreate | null>(null);
  const waveSkipRef = useRef<WaveSkip | null>(null);
  const waveDeleteRef = useRef<WaveSkip | null>(null);
  const [waveStage, setWaveStage] = useState<HTMLDivElement | null>(null);
  const [finishBodyEditFor, setFinishBodyEditFor] = useState<readonly string[]>([]);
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
  const oralGate = useRef({
    holding: false,
    leave: (_go: () => void, _cancel?: () => void) => undefined as void,
  });
  const { draft, textSave } = useDesktopWorkspaceTextDraft(read, oralGate, paired, locale);
  const timing = useTranscriptionTiming(
    locale,
    {
      ...read,
      scopeKey: `${read.sessionId}/${read.model?.manuscriptId}/${read.model?.layerId}/${visible.revision}`,
    },
    host?.desktopCall,
    (go) => filter.leaveRef.current(go),
  );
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
  const storedUnits = useMemo(() => playbackUnits(shownUnits), [shownUnits]);
  const { hasAudio, recordingLinked, textWorkflow, canUnlinkRecording } = desktopManuscriptWorkflow(read.model);
  const aligning =
    hasAudio &&
    featureFlags.desktopTranscriptionUntimedEnabled &&
    (viewModel?.layers ?? []).some(
      (layer) =>
        layer.tierType !== 'symbolic-association' &&
        layer.units.some((unit) => unit.startMs === null || unit.endMs === null),
    );
  const selection = useDesktopTranscriptionSelectionController(
    locate?.unitId ?? null,
    transcriptionSelectionScope(read.sessionId, viewModel),
  );
  const selectPlaybackUnit = (
    unit: DesktopPlaybackUnit,
    event?: SelectionModifiers,
    center = false,
    seek = true,
  ) => {
    const row = selectionRow(unit.id, units, viewModel?.layers, {
      hasAudio,
      playbackSeconds: playback.duration,
    });
    const select = () => {
      selection.selectUnit(unit, event, row, seek);
      if (center) playback.centerUnit(unit);
    };
    if (unit.id === selection.selectedUnitId) select();
    else draft.leave(select);
  };
  const selectPlaybackUnits = (picked: readonly DesktopPlaybackUnit[]) =>
    selectPlaybackUnitsAfterLeave(picked, draft.leave, selection.selectUnits);
  const selectPlaybackUnitRef = useRef(selectPlaybackUnit);
  selectPlaybackUnitRef.current = selectPlaybackUnit;
  const openWaveRegionMenu = useRef<(unitId: string, x: number, y: number) => void>(
    () => undefined,
  );
  const playback = useDesktopTranscriptionMediaController({
    mediaUrl: read.model?.audioUrl ?? null,
    manuscriptId: read.model?.manuscriptId ?? undefined,
    waveformHeight: 224,
    documentSpanSec: 0,
    units: storedUnits,
    selectedUnitId: selection.selectedUnitId,
    selectedUnitIds: selection.selectedUnitIds,
    tierContainerRef: tierRef,
    waveformWheelCaptureRootRef: waveHostRef,
    tierWheelCaptureRootRef: textWheelRef,
    onSelectUnit: (unitId, event) => {
      const unit = units.find((item) => item.id === unitId);
      if (unit) selectPlaybackUnit(unit, event);
    },
    onRegionDblClick: (id) => fitWaveformUnit(id, units, draft.leave, selectPlaybackUnit, playback),
    onRegionContextMenu: (unitId, x, y) => openWaveRegionMenu.current(unitId, x, y),
  });
  const units = useMemo(
    () =>
      layerPlaybackUnits(shownUnits, viewModel?.layers, {
        hasAudio,
        playbackSeconds: playback.duration,
      }),
    [shownUnits, viewModel?.layers, hasAudio, playback.duration],
  );
  const splitUnits = useMemo(
    () => [
      ...units,
      ...(viewModel?.layers ?? [])
        .filter(
          (layer) =>
            layer.modality === 'text' &&
            ['time-aligned', 'time-subdivision'].includes(layer.tierType),
        )
        .flatMap((layer) =>
          layerPlaybackUnits(layer.units, viewModel?.layers, {
            hasAudio,
            playbackSeconds: playback.duration,
          }),
        ),
    ],
    [units, viewModel?.layers, hasAudio, playback.duration],
  );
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
    ...structureFilter(visible.applied, filter.clearForStructure),
    desktopCall: host?.desktopCall,
    reload: () => read.refresh(),
  });
  const split = useDesktopTranscriptionSplitController({
    locale,
    sessionId: read.sessionId,
    textLayerId,
    viewRevision: visible.revision,
    units: splitUnits,
    draft: draft.draft,
    desktopCall: host?.desktopCall,
    hasAudio,
    playheadSec: getTranscriptionPlaybackClockSnapshot,
    selectedUnitIds: selection.selectedUnitIds,
    prepareText: draft.persistForStructure,
    onCommitted: draft.structureCommitted,
    ...structureFilter(visible.applied, filter.clearForStructure),
    reload: () => read.refresh(),
  });
  useEffect(() => {
    const id = selection.selectedUnitId;
    if (paired || id === null || selectedUnit === null || textLayerId === null) return;
    const key = textKey(textLayerId, id);
    const saved = selectedUnit.text;
    textSync.current.syncSaved(key, saved);
    void textSync.current.read(id, textLayerId).then((row) => {
      if (row) textSync.current.restore({ ...row, unitId: key }, saved);
    });
  }, [paired, selectedUnit, selection.selectedUnitId, textLayerId]);

  const laneChrome = useDesktopTranscriptionLaneController({
    sessionId: read.sessionId,
    desktopCall: host?.desktopCall,
    manuscriptId: read.model?.manuscriptId ?? null,
    layers: read.model?.layers,
    selectedUnitId: selection.selectedUnitId,
    selectUnit: (unit) => {
      points.clearSelection();
      selection.selectUnit(unit);
    },
    selectedUnitIds: selection.selectedUnitIds,
    beforeMetadata: (unitIds, go) =>
      oral.leave(() =>
        draft.leave(() => {
          setFinishBodyEditFor([...unitIds]);
          go();
        }),
      ),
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
  const points = useDesktopTranscriptionPointController({ suspended: paired,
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
  const recordingAttach = useDesktopRecordingAttach({
    locale,
    sessionId: read.sessionId,
    manuscriptId: read.model?.manuscriptId ?? null,
    host,
    refresh: read.refresh,
    leave: filter.leaveRef.current,
  });
  const untimed = useDesktopUntimedCommands({
    startTextProject: host?.startTextProject,
    locale,
    sessionId: read.sessionId,
    model: read.model,
    desktopCall: host?.desktopCall,
    selectedIds: selection.selectedUnitIds,
    hasAudio: recordingLinked,
    textWorkflow,
    ...(read.model?.manuscriptId ? { attachRecording: recordingAttach.ask } : {}),
    ...(canUnlinkRecording ? { detachRecording: () => timing.detachMedia(read.model?.manuscriptId) } : {}),
    filterActive: visible.applied,
    revision: visible.revision,
    refresh: read.refresh,
    leave: filter.leaveRef.current,
    restoreAll: () => {
      if (visible.applied) filter.clearForStructure();
    },
    prepareText: draft.persistForStructure,
    committedText: draft.structureCommitted,
    selectManuscript: (id, sessionId) => {
      if (sessionId) read.adoptOpenedSession(sessionId);
      read.selectManuscript(id, undefined, sessionId);
    },
  });
  const nextBody = (...args: Parameters<typeof untimed.next>) => void untimed.next(...args);
  const sideActions = useRef({ draft, read, selection, oral, laneChrome, timing, playback });
  sideActions.current = { draft, read, selection, oral, laneChrome, timing, playback };
  const selectedEditRequest = useRef<string | null>(null);
  const segmentLocate = useRef<{ unitId: string; layerId: string } | null>(null);
  useEffect(() => {
    const request = untimed.editRequest;
    if (request && selectedEditRequest.current !== request.nonce) {
      const row = selectionRow(request.unitId, units, viewModel?.layers, {
        hasAudio,
        playbackSeconds: playback.duration,
      });
      const unit = row.find((item) => item.id === request.unitId);
      if (unit) {
        selectedEditRequest.current = request.nonce;
        sideActions.current.selection.selectUnit(unit, undefined, row);
      }
    }
    const pending = segmentLocate.current;
    if (!pending || read.model?.layerId !== pending.layerId) return;
    const row = selectionRow(pending.unitId, units, viewModel?.layers, {
      hasAudio,
      playbackSeconds: playback.duration,
    });
    const unit = row.find((item) => item.id === pending.unitId);
    if (!unit) return;
    segmentLocate.current = null;
    sideActions.current.selection.selectUnit(unit, undefined, row);
    sideActions.current.playback.centerUnit(unit);
  }, [
    untimed.editRequest,
    units,
    viewModel?.layers,
    hasAudio,
    playback.duration,
    read.model?.layerId,
  ]);

  const playbackDuration = playback.duration;
  const readModel = read.model;
  const selectedUnitId = selection.selectedUnitId;
  const { clear, setCriteria, refresh, retryNotes } = filter;
  const manuscriptList = useMemo(() => {
    const filterSpeakers = [...(laneChrome.menu?.recent ?? []), ...(laneChrome.menu?.rest ?? [])];
    return (
      <DesktopTranscriptionSidePane
        locale={locale}
        model={readModel}
        units={units}
        durationLabel={
          hasAudio && playbackDuration > 0 ? formatManuscriptDuration(playbackDuration) : null
        }
        segmentFilter={segmentFilterBindings(visible, filterSpeakers, {
          onCriteria: setCriteria,
          onRefresh: refresh,
          onClear: clear,
          onRetryNotes: () => void retryNotes(),
        })}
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
        onSelectUnit={(unitId, layerId) => {
          if (layerId && readModel?.manuscriptId && layerId !== readModel.layerId) {
            sideActions.current.draft.leave(() => {
              segmentLocate.current = { unitId, layerId };
              sideActions.current.read.selectManuscript(readModel.manuscriptId!, layerId);
            });
            return;
          }
          const unit = units.find((item) => item.id === unitId);
          if (unit) selectPlaybackUnitRef.current(unit, undefined, true);
        }}
        onDetachRecording={canUnlinkRecording
          ? () => void sideActions.current.timing.detachMedia(readModel?.manuscriptId)
          : undefined}
      />
    );
  }, [
    hasAudio,
    canUnlinkRecording,
    layerActions,
    layerRequest,
    locale,
    playbackDuration,
    readModel,
    selectedUnitId,
    laneChrome.menu,
    visible,
    clear,
    setCriteria,
    refresh,
    retryNotes,
    units,
  ]);
  useRegisterAppSidePane({
    subtitle: '',
    content: manuscriptList,
    enabled: hasAudio || Boolean(read.model?.manuscriptId),
  });
  if (host === null) return <Navigate to="/" replace />;
  return (
    <section
      className={`desktop-tx-workspace${layerView.headerFolded ? ' is-header-folded' : ''}${layerView.compact ? ' is-compact' : ''}${hasAudio ? '' : ' is-no-audio'}${aligning ? ' is-aligning' : ''}`}
      data-testid="desktop-transcription-workspace"
    >
      {featureFlags.desktopPairedReadingV1Enabled ? <DesktopRailSubnav label={t(locale, 'transcription.subnav.group')} items={[{ id: 'timeline', label: t(locale, 'transcription.subnav.timeline'), icon: 'Rows3' }, { id: 'paired', label: t(locale, 'transcription.subnav.paired'), icon: 'Columns2' }]} current={paired ? 'paired' : 'timeline'} onSelect={id => filter.leaveRef.current(() => setPaired(id === 'paired'))} /> : null}
      <div className="desktop-tx-workspace__body">
        <div className="desktop-tx-workspace__main">
          {untimed.notice}
          {read.error.length > 0 ? <p role="alert">{read.error}</p> : null}
          {hasAudio ? (
            <DesktopPlaybackControls
              read={read}
              desktopCall={host?.desktopCall}
              locale={locale}
              playback={playback}
              compact={layerView.compact}
              onToggleCompact={paired ? undefined : layerView.toggleCompact}
              actions={untimed.controls} followSlot={paired ? setFollowHost : undefined}
            />
          ) : featureFlags.desktopTranscriptionUntimedEnabled && read.model?.manuscriptId ? (
            <div className="desktop-tx-bar" data-testid="desktop-playback-bar">
              {untimed.controls}
            </div>
          ) : null}
          <div className={paired ? "desktop-tx-stage is-paired-reading" : "desktop-tx-stage"}>
            {hasAudio ? (
              <DesktopTranscriptionWaveBand
                locale={locale}
                playback={playback}
                headerFolded={layerView.headerFolded}
                onToggleHeader={paired ? undefined : layerView.toggleHeader}
                tierRef={tierRef}
                {...(timing.alignment ? { alignment: timing.alignment } : {})}
                units={units}
                selectedUnit={selectedUnit}
                selection={selection}
                waveHostRef={waveHostRef}
                waveCreateRef={waveCreateRef}
                setWaveStage={setWaveStage}
                onWaveMenu={setWaveMenu}
                scopeKey={`${read.sessionId}/${read.model?.manuscriptId}/${read.model?.layerId}/${visible.revision}`}
              />
            ) : units.length === 0 && !read.model?.layerId ? (
              featureFlags.desktopTranscriptionUntimedEnabled &&
              read.model?.manuscriptId &&
              read.model.layers.length === 0 ? (
                <div className="desktop-tx-no-audio">
                  <p>{t(locale, 'app.desktopTranscription.noTextLayers')}</p>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() =>
                      layerActions.create(
                        'transcription',
                        t(locale, 'app.desktopTranscription.contextLayerTranscription'),
                      )
                    }
                  >
                    {t(locale, 'app.desktopTranscription.createTranscriptionLayer')}
                  </button>
                </div>
              ) : (
                <DesktopNoAudioState
                  onImport={read.importRecording}
                  {...(featureFlags.desktopTranscriptionUntimedEnabled
                    ? {
                        onNewText: () => void untimed.ask('new'),
                        busy: untimed.busy,
                      }
                    : {})}
                />
              )
            ) : null}
            {timing.dialog}
            <DesktopLayerDragReason locale={locale} drag={layerActions.drag} />
            {paired && read.model?.manuscriptId ? (
              <DesktopPairedReading key={read.model.manuscriptId} locale={locale} model={read.model}
                visibleLayers={visible.applied ? viewModel?.layers : undefined} selectedIds={selection.selectedUnitIds}
                edit={{draft, read: read.readTextDraft, leave: filter.leaveRef.current, next: textWorkflow ? nextBody : undefined, disabled: untimed.bodyDisabled}}
                editRequest={untimed.editRequest} onAdd={featureFlags.desktopTranscriptionUntimedEnabled && textWorkflow ? untimed.addAfter : undefined} addDisabled={untimed.addDisabled} auditionRange={playback.auditionRange} followHost={followHost} speakerName={laneChrome.nameOf} isPlaying={playback.isPlaying} canPlay={playback.isReady}
                onSelect={(unit, event) => selectPlaybackUnit(unit, event, !playback.isPlaying, false)} menuRef={segmentMenuRef} onLayerStyle={layerActions.setStyle} metadata={laneChrome.metadata}
                onPlay={(unit, current) => current ? playback.endRange() : playback.playRange(unit.startTime, unit.endTime)} onSwitchSource={id => { const manuscriptId = read.model?.manuscriptId; if (manuscriptId) read.selectManuscript(manuscriptId, id); }} management={{onCommand: runLayerCommand, loadOrthographies: layerActions.orthographies, drag: layerActions.drag, create: {layers: read.model.layers, links: read.model.links, canCreatePoint: false, onCreate: layerActions.create, onCreatePair: (kind, audioName, textName, sourceLayerId) => layerActions.createPair(kind, audioName, textName, sourceLayerId, audioLayerId => { layerView.reveal([audioLayerId]); setPaired(false); })}}}
              />
            ) : null}
            <div ref={textWheelRef} className="desktop-tx-tiers" hidden={paired && Boolean(read.model?.manuscriptId)}>
              <DesktopTranscriptionLane
                locale={locale}
                alignmentPreview={timing.preview}
                sessionId={read.sessionId}
                manuscriptId={read.model?.manuscriptId ?? null}
                layerId={read.model?.layerId ?? null}
                layers={viewModel?.layers}
                allLayers={read.model?.layers}
                viewRevision={visible.revision}
                filterActive={visible.applied}
                links={read.model?.links}
                view={layerView}
                desktopCall={host?.desktopCall}
                sourceUnits={sourceUnits}
                units={units}
                hasAudio={hasAudio}
                duration={hasAudio ? playback.duration : playback.documentSpanSec}
                zoomPxPerSec={playback.zoomPxPerSec}
                selectedUnitId={selection.selectedUnitId}
                selectedUnitIds={selection.selectedUnitIds}
                bodyDraft={draft.draft}
                editRequest={untimed.editRequest}
                finishBodyEditFor={finishBodyEditFor}
                bodyDisabled={untimed.bodyDisabled}
                {...(featureFlags.desktopTranscriptionUntimedEnabled && textWorkflow
                  ? { onAddUntimed: untimed.addAfter }
                  : {})}
                addDisabled={untimed.addDisabled}
                {...(textWorkflow ? { onNextBody: nextBody } : {})}
                onEditBody={draft.edit}
                onComposeBody={draft.setComposing}
                onCommitBody={() =>
                  void (untimed.busy
                    ? Promise.resolve(false)
                    : featureFlags.desktopTranscriptionBatchEditingEnabled &&
                        (waveMenu !== null || merge.dialog !== null)
                      ? draft.persistForStructure()
                      : draft.commit())
                }
                onPreserveBody={draft.persistForStructure}
                onSelectUnit={(unit, modifiers, seek) => {
                  points.clearSelection();
                  selectPlaybackUnit(unit, modifiers, false, seek);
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
                onAssignTime={timing.open}
                {...(featureFlags.desktopTranscriptionUntimedEnabled && textWorkflow
                  ? { onClearTime: timing.clear }
                  : {})}
                waveStage={waveStage}
                segmentMenuRef={segmentMenuRef} paired={paired} pairedStatusHost={pairedStatusHost} onWaveSegmentMenu={(unitId, x, y) => openWaveRegionMenu.current(unitId, x, y)}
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
            </div>{paired && <div ref={setPairedStatusHost} />}
          </div>
        </div>
      </div>
      <DesktopTranscriptionFeedback
        locale={locale}
        draft={draft}
        outcome={textSave.outcome(draft.draft)}
        model={viewModel}
        units={units}
        selectedUnitId={selectedUnitId}
        selectedCount={selection.selectedUnitIds.length}
        hasAudio={hasAudio}
        playbackSeconds={playback.duration}
        hint={layerActions.drag.reasonKey ? t(locale, layerActions.drag.reasonKey) : null}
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
      {recordingAttach.dialog}
      {untimed.dialog}
    </section>
  );
}
