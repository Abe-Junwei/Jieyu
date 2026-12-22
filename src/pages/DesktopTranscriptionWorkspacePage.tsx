import { timelinePlayback, type ReturnToSentence } from './desktopTimelinePlayback';
import { PanelButton } from '../components/ui/PanelButton';
import { useDesktopWorkspaceSidePane } from './useDesktopWorkspaceSidePane';
import { fitWaveformUnit, selectPlaybackUnitsAfterLeave } from './desktopWaveformFit';
import { DesktopWavePreferences } from './DesktopWavePreferences';
import { DesktopTranscriptionStatusProvider } from '../components/transcription/DesktopTranscriptionStatusBar';
import { DesktopPairedReading } from './DesktopPairedReading';
import { DesktopRailSubnav } from './DesktopRailSubnav';
import { desktopManuscriptWorkflow } from './desktopUntimedCommandContext';
import { useDesktopRecordingAttach } from './useDesktopRecordingAttach';
import {
  DesktopSourceAlignmentSlot,
  hasUntimedLayerUnit,
  useProjectedSourceAlignment,
  useSourceAlignmentWaveProps,
} from './DesktopSourceAlignmentSlot';
import { useClearUnitRangeReview } from './useClearUnitRangeReview';
import { useDesktopUntimedCommands } from './useDesktopUntimedCommands';
import { usePlaybackRows } from './useDesktopSplitUnits';
import { DesktopTranscriptionWaveBand } from './DesktopTranscriptionWaveBand';
import { structureFilter } from './DesktopTranscriptionSegmentFilter';
import { useDesktopSegmentFilterController } from './useDesktopSegmentFilterController';
import { playbackUnits, transcriptionSelectionScope } from './desktopTranscriptionSpeakerFilter';
import { featureFlags } from '../ai/config/featureFlags';
import { speakerMenuProps } from './desktopSpeakerLanes';
import { DesktopTranscriptionFeedback } from './DesktopTranscriptionFeedback';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { DesktopTranscriptionOralTools } from './DesktopTranscriptionOralTools';
import { ToastProvider } from '../contexts/ToastContext';
import { readDesktopProjectHost } from '../desktop/projectReadHost';
import { useSelectedTextDraft, useDesktopWorkspaceTextDraft } from './useDesktopWorkspaceTextDraft';
import { textKey } from './desktopTranscriptionTextKey';
import { t, useLocale } from '../i18n';
import { DesktopNoAudioState } from './DesktopNoAudioState';
import { TranscriptionParticipants } from './TranscriptionParticipants';
import { DesktopPlaybackControls } from './DesktopTranscriptionWorkspaceControls';
import { DesktopTranscriptionWaveMenu, type WaveMenuState } from './DesktopTranscriptionWaveMenu';
import { useDesktopTranscriptionSplitController } from './useDesktopTranscriptionSplitController';
import { mergeBody } from './desktopTranscriptionMerge';
import { useDesktopTranscriptionTiming } from './DesktopTranscriptionAssignTimeDialog';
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
import { useWorkspaceSpeakerLanes } from './useWorkspaceSpeakerLanes';
import type { LayerListRequest } from './DesktopTranscriptionLayerList';
import { runWorkspaceLayerCommand, type LayerCommandId } from './desktopTranscriptionLayerCommands';
import { DesktopLayerDragReason } from './useDesktopTranscriptionLayerDragController';
import { useDesktopTranscriptionOralController } from './useDesktopTranscriptionOralController';
import { useDesktopTranscriptionPointController } from './useDesktopTranscriptionPointController';
import { DesktopOralLeaveDialog } from './DesktopOralLeaveDialog';
import {
  DesktopTranscriptionLane,
  type WaveCreate,
  type WaveSkip,
} from './DesktopTranscriptionLane';
import { type DesktopPlaybackUnit } from './useDesktopTranscriptionMediaController';
import { DesktopVideoWorkspace } from './DesktopVideoWorkspace';
import { useDesktopTranscriptionVideoPlayback } from './useDesktopTranscriptionVideoPlayback';
import '../styles/pages/desktop-transcription-workspace.css';
import '../styles/pages/transcription-waveform.css';

export function DesktopTranscriptionWorkspacePage() {
  return (
    <ToastProvider>
      <DesktopTranscriptionStatusProvider>
        <DesktopWavePreferences>
          <DesktopTranscriptionWorkspace />
        </DesktopWavePreferences>
      </DesktopTranscriptionStatusProvider>
    </ToastProvider>
  );
}
function DesktopTranscriptionWorkspace() {
  const [paired, setPaired] = useState(false);
  const [followHost, setFollowHost] = useState<HTMLSpanElement | null>(null),
    [pairedStatusHost, setPairedStatusHost] = useState<HTMLDivElement | null>(null);
  const locale = useLocale();
  const navigate = useNavigate();
  const associateAsset = featureFlags.desktopProjectAssetsV1Enabled
    ? (unitId: string) =>
        void navigate(`/?assetTarget=unit&assetTargetId=${encodeURIComponent(unitId)}`)
    : undefined;
  const filter = useDesktopSegmentFilterController(readDesktopProjectHost());
  const host = filter.host;
  const historyGate = useRef<((show: () => void) => void) | null>(null);
  const tierRef = useRef<HTMLDivElement | null>(null);
  const textWheelRef = useRef<HTMLDivElement | null>(null);
  const segmentMenuRef =
    useRef<
      NonNullable<
        React.ComponentProps<typeof DesktopTranscriptionLane>['segmentMenuRef']
      >['current']
    >(null);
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
  const viewScope = `${read.sessionId}/${read.model?.manuscriptId}/${read.model?.layerId}/${visible.revision}`;
  const { sourceAlign, viewModel, sourceUnits } = useProjectedSourceAlignment({
    host,
    read,
    formalModel: visible.model,
  });
  const layerView = useDesktopLayerView(read.model?.manuscriptId ?? null);
  const oralGate = useRef({
    holding: false,
    leave: (_go: () => void, _cancel?: () => void) => undefined as void,
  });
  const {
    hasAudio: hasMedia,
    recordingLinked,
    textWorkflow,
    canUnlinkRecording,
  } = desktopManuscriptWorkflow(read.model);
  const videoOnly =
    read.model?.manuscripts.find((item) => item.id === read.model?.manuscriptId)?.videoOnly ===
    true;
  const aligning =
    hasMedia &&
    !videoOnly &&
    featureFlags.desktopTranscriptionUntimedEnabled &&
    hasUntimedLayerUnit(viewModel?.layers);
  const { draft, outcome, openBody } = useDesktopWorkspaceTextDraft(
    read,
    oralGate,
    paired,
    locale,
    host,
    featureFlags.desktopLocalDraftEnabled &&
      hasMedia &&
      !videoOnly &&
      !paired &&
      !hasUntimedLayerUnit(viewModel?.layers),
  );
  const timing = useDesktopTranscriptionTiming(
    locale,
    { ...read, scopeKey: viewScope },
    host?.desktopCall,
    (go) => filter.leaveRef.current(go),
  );
  const shownUnits = viewModel?.units;
  const storedUnits = useMemo(() => playbackUnits(shownUnits), [shownUnits]);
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
    const row = rowFor(unit.id);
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
  const playback = useDesktopTranscriptionVideoPlayback({
    sessionId: read.sessionId,
    videoOnly,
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
    clampToMedia: sourceAlign.pending,
  });
  const receiver = useRef<ReturnToSentence | null>(null);
  const timelinePlayer = timelinePlayback(playback, receiver, paired);
  const { units, projectUnits, splitUnits, rowFor } = usePlaybackRows(
    viewModel,
    hasMedia,
    playback.duration,
  );
  const sourceWaveProps = useSourceAlignmentWaveProps(
    locale,
    sourceAlign,
    viewModel?.layers,
    playback.duration,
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
            scopeKey: viewScope,
          }),
        );
    }
  };
  useEffect(() => {
    if (waveMenu === null) return;
    if (
      waveMenu.scopeKey !== viewScope ||
      (waveMenu.unitId !== null &&
        JSON.stringify(waveMenu.unitIds) !== JSON.stringify(selection.selectedUnitIds))
    )
      setWaveMenu(null);
  }, [waveMenu, viewScope, selection.selectedUnitIds]);
  selection.seekToRef.current = playback.seekTo;
  const selectedUnit = units.find((unit) => unit.id === selection.selectedUnitId) ?? null;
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
    desktopCall: host?.desktopCall,
    hasAudio: hasMedia,
    playheadSec: getTranscriptionPlaybackClockSnapshot,
    selectedUnitIds: selection.selectedUnitIds,
    prepareText: draft.persistForStructure,
    onCommitted: draft.structureCommitted,
    ...structureFilter(visible.applied, filter.clearForStructure),
    reload: () => read.refresh(),
  });
  useSelectedTextDraft(read, draft, paired ? null : selectedUnit, locale);
  const layerActions = useDesktopTranscriptionLayerController({
    sessionId: read.sessionId,
    desktopCall: host?.desktopCall,
    manuscriptId: read.model?.manuscriptId ?? null,
    layers: read.model?.layers,
    links: read.model?.links,
    currentLayerId: read.model?.layerId ?? null,
    selectConvertedLayer: read.selectConvertedLayer,
    revealConvertedHost: (hostId) => layerView.reveal([hostId]),
    refresh: () => read.refresh(),
    beforeMetadata: (open) => oral.leave(() => draft.leave(open)),
    onLayerMoved: (layerId, hostIds) => {
      layerView.reveal(hostIds);
      const manuscriptId = read.model?.manuscriptId;
      if (manuscriptId) read.selectManuscript(manuscriptId, layerId);
    },
  });
  const points = useDesktopTranscriptionPointController({
    suspended: paired || sourceAlign.pending,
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
    createLayer: layerActions.createConfigured,
    sessionId: read.sessionId,
    desktopCall: host?.desktopCall,
    audioLayerIds: (read.model?.layers ?? []).flatMap((layer) =>
      layer.modality === 'audio' ? [layer.id] : [],
    ),
    structureKey: (sourceUnits ?? []).map((unit) => unit.id).join('\n'),
    refresh: () => read.refresh(),
  });
  const laneChrome = useWorkspaceSpeakerLanes(
    viewScope,
    read,
    host,
    selection,
    playback,
    points,
    oral,
    draft,
    setFinishBodyEditFor,
  );
  oralGate.current = {
    get holding() {
      return sourceAlign.holding() || oral.holding || split.blocked || merge.blocked;
    },
    leave: (go, cancel) => {
      if (split.blocked || merge.blocked) cancel?.();
      else sourceAlign.leave(() => oral.leave(go, cancel), cancel);
    },
  };
  filter.leaveRef.current = (go) =>
    oralGate.current.leave(() =>
      draft.leave(() => {
        void points.commitLabel().then((ok) => {
          if (ok !== false) go();
        });
      }),
    );
  const [layerRequest, setLayerRequest] = useState<LayerListRequest | null>(null);
  const layerRequestNonce = useRef(0);
  const runLayerCommand = (layerId: string, command: LayerCommandId) =>
    runWorkspaceLayerCommand(layerId, command, layerActions, filter.leaveRef.current, (action) => {
      layerRequestNonce.current += 1;
      setLayerRequest({ nonce: layerRequestNonce.current, layerId, action });
    });
  const recordingAttach = useDesktopRecordingAttach({
    locale,
    sessionId: read.sessionId,
    manuscriptId: read.model?.manuscriptId ?? null,
    host,
    model: read.model,
    view: visible,
    restoreFullView: filter.clearForStructure,
    refresh: read.refresh,
    leave: filter.leaveRef.current,
  });
  const untimed = useDesktopUntimedCommands({
    creationHost: host ?? undefined,
    adoptSession: read.adoptOpenedSession,
    locale,
    sessionId: read.sessionId,
    model: read.model,
    desktopCall: host?.desktopCall,
    selectedIds: selection.selectedUnitIds,
    hasAudio: recordingLinked,
    textWorkflow,
    ...(read.model?.manuscriptId ? { attachRecording: recordingAttach.ask } : {}),
    ...(canUnlinkRecording
      ? { detachRecording: () => timing.detachMedia(read.model?.manuscriptId) }
      : {}),
    filterActive: visible.applied,
    revision: visible.revision,
    refresh: read.refresh,
    leave: filter.leaveRef.current,
    restoreAll: () => {
      if (visible.applied) filter.clearForStructure();
    },
    prepareText: draft.persistForStructure,
    textBasis: (unitId) => draft.textBasis(unitId),
    committedText: draft.structureCommitted,
    selectManuscript: (id, sessionId) => {
      if (sessionId) read.adoptOpenedSession(sessionId);
      read.selectManuscript(id, undefined, sessionId);
    },
  });
  const clearRangeReview = useClearUnitRangeReview(locale, host, read.sessionId, read.refresh);
  const nextBody = (...args: Parameters<typeof untimed.next>) => void untimed.next(...args);
  useDesktopWorkspaceSidePane({
    locale,
    draft,
    read,
    selection,
    oral,
    laneChrome,
    timing,
    playback,
    filter,
    visible,
    layerActions,
    layerRequest,
    editRequest: untimed.editRequest,
    units,
    hasAudio: hasMedia,
    canUnlinkRecording,
    selectPlaybackUnitRef,
  });
  const statusUnits = rowFor(selection.selectedUnitId);
  const frameEdit = timing.frameEdit(selectedUnit, selection.selectedUnitIds, sourceAlign.pending);
  if (host === null) return <Navigate to="/" replace />;
  return (
    <section
      data-dense-axis={
        (featureFlags.desktopDenseTimelineEnabled && hasMedia && !paired) || undefined
      }
      className={`desktop-tx-workspace${layerView.headerFolded ? ' is-header-folded' : ''}${layerView.compact ? ' is-compact' : ''}${hasMedia ? '' : ' is-no-audio'}${aligning ? ' is-aligning' : ''}`}
      data-testid="desktop-transcription-workspace"
    >
      {featureFlags.desktopPairedReadingV1Enabled ? (
        <DesktopRailSubnav
          label={t(locale, 'transcription.subnav.group')}
          items={[
            { id: 'timeline', label: t(locale, 'transcription.subnav.timeline'), icon: 'Rows3' },
            { id: 'paired', label: t(locale, 'transcription.subnav.paired'), icon: 'Columns2' },
          ]}
          current={paired ? 'paired' : 'timeline'}
          onSelect={(id) => filter.leaveRef.current(() => setPaired(id === 'paired'))}
        />
      ) : null}
      <div className="desktop-tx-workspace__body">
        <div className="desktop-tx-workspace__main">
          {untimed.notice}
          {read.error.length > 0 ? <p role="alert">{read.error}</p> : null}
          <DesktopPlaybackControls
            read={read}
            desktopCall={host.desktopCall}
            hasMedia={hasMedia}
            locale={locale}
            playback={playback}
            compact={layerView.compact}
            onToggleCompact={paired ? undefined : layerView.toggleCompact}
            sourceControl={playback.videoSourceControl(recordingAttach.sourceControl)}
            actions={untimed.controls}
            videoOnly={videoOnly}
            followSlot={paired ? setFollowHost : undefined}
          />
          <DesktopSourceAlignmentSlot
            locale={locale}
            sourceAlign={sourceAlign}
            units={units}
            selectedUnitId={selection.selectedUnitId}
            playback={playback}
            sessionId={read.sessionId}
            host={host}
            refresh={read.refresh}
          />
          <DesktopVideoWorkspace {...playback.videoWorkspace} paired={paired} frameEdit={frameEdit}>
            {hasMedia ? (
              <DesktopTranscriptionWaveBand
                locale={locale}
                videoOnly={videoOnly}
                playback={timelinePlayer.wave}
                headerFolded={layerView.headerFolded}
                onToggleHeader={paired ? undefined : layerView.toggleHeader}
                tierRef={tierRef}
                {...(timing.alignment ? { alignment: timing.alignment } : {})}
                {...sourceWaveProps}
                units={units}
                selectedUnit={selectedUnit}
                selection={selection}
                waveHostRef={waveHostRef}
                waveCreateRef={waveCreateRef}
                setWaveStage={setWaveStage}
                onWaveMenu={setWaveMenu}
                scopeKey={viewScope}
              />
            ) : units.length === 0 && !read.model?.layerId ? (
              featureFlags.desktopTranscriptionUntimedEnabled &&
              read.model?.manuscriptId &&
              read.model.layers.length === 0 ? (
                <div className="desktop-tx-no-audio">
                  <p>{t(locale, 'app.desktopTranscription.noTextLayers')}</p>
                  <PanelButton
                    variant="primary"
                    onClick={() =>
                      layerActions.create(
                        'transcription',
                        t(locale, 'app.desktopTranscription.contextLayerTranscription'),
                      )
                    }
                  >
                    {t(locale, 'app.desktopTranscription.createTranscriptionLayer')}
                  </PanelButton>
                </div>
              ) : (
                <DesktopNoAudioState
                  onImport={untimed.newRecording}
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
              <DesktopPairedReading
                key={read.model.manuscriptId}
                locale={locale}
                model={read.model}
                visibleLayers={visible.applied ? viewModel?.layers : undefined}
                selectedIds={selection.selectedUnitIds}
                edit={{
                  draft,
                  openBody,
                  leave: filter.leaveRef.current,
                  next: textWorkflow ? nextBody : undefined,
                  disabled: untimed.bodyDisabled,
                }}
                editRequest={untimed.editRequest}
                onAdd={
                  featureFlags.desktopTranscriptionUntimedEnabled && textWorkflow
                    ? untimed.addAfter
                    : undefined
                }
                addDisabled={untimed.addDisabled}
                auditionRange={playback.auditionRange}
                followHost={followHost}
                speakerName={laneChrome.nameOf}
                isPlaying={playback.isPlaying}
                canPlay={playback.isReady}
                onSelect={(unit, event) =>
                  selectPlaybackUnit(unit, event, !playback.isPlaying, false)
                }
                menuRef={segmentMenuRef}
                onLayerStyle={layerActions.setStyle}
                metadata={laneChrome.metadata}
                onPlay={(unit, current) =>
                  current ? playback.endRange() : playback.playRange(unit.startTime, unit.endTime)
                }
                onSwitchSource={(id) => {
                  const manuscriptId = read.model?.manuscriptId;
                  if (manuscriptId) read.selectManuscript(manuscriptId, id);
                }}
                management={{
                  onCommand: runLayerCommand,
                  loadOrthographies: layerActions.orthographies,
                  drag: layerActions.drag,
                  create: {
                    layers: read.model.layers,
                    links: read.model.links,
                    canCreatePoint: false,
                    onConvert: layerActions.convert,
                    onCreate: layerActions.create,
                    onCreatePair: (kind, audioName, textName, sourceLayerId) =>
                      layerActions.createPair(
                        kind,
                        audioName,
                        textName,
                        sourceLayerId,
                        (audioLayerId) => {
                          layerView.reveal([audioLayerId]);
                          setPaired(false);
                        },
                      ),
                  },
                }}
              />
            ) : null}
            <div
              ref={textWheelRef}
              className="desktop-tx-tiers"
              hidden={paired && Boolean(read.model?.manuscriptId)}
            >
              <DesktopTranscriptionLane
                projectUnits={projectUnits}
                tierRootRef={textWheelRef}
                sourceAlign={sourceWaveProps.sourceAlign}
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
                hasAudio={hasMedia}
                duration={hasMedia ? playback.duration : playback.documentSpanSec}
                loadingOverview={
                  !paired &&
                  !videoOnly &&
                  !playback.isReady &&
                  !playback.loadError &&
                  playback.timeWindow?.end === 0 &&
                  playback.spectrumMediaUrl &&
                  playback.waveWidth > 0
                    ? { url: playback.spectrumMediaUrl, width: playback.waveWidth }
                    : undefined
                }
                zoomPxPerSec={playback.zoomPxPerSec}
                selectedUnitId={selection.selectedUnitId}
                selectedUnitIds={selection.selectedUnitIds}
                bodyDraft={draft.draft}
                draftSource={draft.source}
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
                onCommitBody={() => {
                  // Merge already persisted the draft before taking its preview. Rewriting it on
                  // dialog focus changes updated_at and invalidates that same preview.
                  if (untimed.busy || merge.dialog !== null) return;
                  if (featureFlags.desktopTranscriptionBatchEditingEnabled && waveMenu !== null)
                    void draft.persistForStructure();
                  else void draft.commit();
                }}
                onPreserveBody={draft.persistForStructure}
                timelineKeys={timelinePlayer.keys}
                atMaxZoom={playback.zoomPercent >= playback.maxZoomPercent}
                zoomToUnit={playback.zoomToUnit}
                revealTime={playback.revealTime}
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
                timeWindow={paired ? undefined : playback.timeWindow}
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
                historyGate={historyGate}
                segmentMenuRef={segmentMenuRef}
                onAssociateAsset={associateAsset}
                paired={paired}
                pairedStatusHost={pairedStatusHost}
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
                onConvert={layerActions.convert}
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
                onOpenBody={openBody}
              />
            </div>
            {paired && <div ref={setPairedStatusHost} />}
          </DesktopVideoWorkspace>
        </div>
      </div>
      <DesktopTranscriptionFeedback
        {...{ locale, draft, host }}
        read={{
          sessionId: read.sessionId,
          historyManuscriptId: read.historyManuscriptId,
          refresh: read.refresh,
        }}
        playback={{ isPlaying: playback.isPlaying, togglePlayback: playback.togglePlayback }}
        prepareHistory={(show) => {
          if (!untimed.busy && !oralGate.current.holding && !read.selectionPending)
            filter.leaveRef.current(() => historyGate.current?.(show));
        }}
        outcome={outcome}
        manuscriptId={viewModel?.manuscriptId ?? null}
        index={statusUnits.findIndex((unit) => unit.id === selection.selectedUnitId) + 1}
        total={statusUnits.length}
        selectedCount={selection.selectedUnitIds.length}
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
          onClearRangeReview={clearRangeReview}
        />
      )}
      {laneChrome.dialog}
      {featureFlags.desktopInterlocutorsEnabled && read.sessionId && (
        <TranscriptionParticipants
          key={read.sessionId}
          {...{ host, read, filter, sessionId: read.sessionId, leave: filter.leaveRef.current }}
          refresh={read.refresh}
        />
      )}
      {oral.ask ? (
        <DesktopOralLeaveDialog
          saving={oral.saving}
          saveFailed={oral.saveFailed}
          onSave={() => oral.saveAndLeave()}
          onDiscard={() => oral.discardAndLeave()}
          onStay={() => oral.stay()}
        />
      ) : null}
      {recordingAttach.dialog}
      {untimed.dialog}
      {layerActions.dialog}
    </section>
  );
}
