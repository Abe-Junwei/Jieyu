import { featureFlags } from '../ai/config/featureFlags';
import { SelectedInterlocutors } from './SelectedInterlocutors';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useRegisterAppSidePane } from '../contexts/AppSidePaneContext';
import { type Locale } from '../i18n';
import { DesktopTranscriptionSidePane, sideModel } from './DesktopTranscriptionSidePane';
import { formatManuscriptDuration } from './DesktopTranscriptionWorkspaceControls';
import { segmentFilterBindings } from './DesktopTranscriptionSegmentFilter';
import { selectionRow } from './desktopTranscriptionSpeakerFilter';
import type { LayerListRequest } from './DesktopTranscriptionLayerList';
import type { useDesktopWorkspaceTextDraft } from './useDesktopWorkspaceTextDraft';
import type { useDesktopProjectReadController } from './useDesktopProjectReadController';
import type {
  useDesktopTranscriptionSelectionController,
  SelectionModifiers,
} from './useDesktopTranscriptionSelectionController';
import type { useDesktopTranscriptionOralController } from './useDesktopTranscriptionOralController';
import type { useDesktopTranscriptionLaneController } from './useDesktopTranscriptionLaneController';
import type { useDesktopTranscriptionTiming } from './DesktopTranscriptionAssignTimeDialog';
import type {
  useDesktopTranscriptionMediaController,
  DesktopPlaybackUnit,
} from './useDesktopTranscriptionMediaController';
import type { useDesktopTranscriptionLayerController } from './useDesktopTranscriptionLayerController';
import type { useDesktopSegmentFilterController } from './useDesktopSegmentFilterController';
import type { useDesktopUntimedCommands } from './useDesktopUntimedCommands';

/** Side-pane selection and stable rendering; body keystrokes do not rebuild its content. */
export function useDesktopWorkspaceSidePane(input: {
  locale: Locale;
  draft: ReturnType<typeof useDesktopWorkspaceTextDraft>['draft'];
  read: ReturnType<typeof useDesktopProjectReadController>;
  selection: ReturnType<typeof useDesktopTranscriptionSelectionController>;
  oral: ReturnType<typeof useDesktopTranscriptionOralController>;
  laneChrome: ReturnType<typeof useDesktopTranscriptionLaneController>;
  timing: ReturnType<typeof useDesktopTranscriptionTiming>;
  playback: ReturnType<typeof useDesktopTranscriptionMediaController>;
  filter: ReturnType<typeof useDesktopSegmentFilterController>;
  visible: ReturnType<ReturnType<typeof useDesktopSegmentFilterController>['project']>;
  layerActions: ReturnType<typeof useDesktopTranscriptionLayerController>;
  layerRequest: LayerListRequest | null;
  editRequest: ReturnType<typeof useDesktopUntimedCommands>['editRequest'];
  units: readonly DesktopPlaybackUnit[];
  hasAudio: boolean;
  canUnlinkRecording: boolean;
  selectPlaybackUnitRef: RefObject<
    (
      unit: DesktopPlaybackUnit,
      event?: SelectionModifiers,
      center?: boolean,
      seek?: boolean,
    ) => void
  >;
}) {
  const {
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
    editRequest,
    units,
    hasAudio,
    canUnlinkRecording,
    selectPlaybackUnitRef,
  } = input;
  const viewModel = visible.model;
  const sideActions = useRef({ draft, read, selection, oral, laneChrome, timing, playback });
  sideActions.current = { draft, read, selection, oral, laneChrome, timing, playback };
  const selectedEditRequest = useRef<string | null>(null);
  const segmentLocate = useRef<{ unitId: string; layerId: string } | null>(null);
  useEffect(() => {
    const request = editRequest;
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
  }, [editRequest, units, viewModel?.layers, hasAudio, playback.duration, read.model?.layerId]);

  const playbackDuration = playback.duration;
  const readModel = read.model;
  const summary = useMemo(() => sideModel(readModel), [readModel]);
  const progress = useMemo(
    () => ({
      total: units.length,
      timed: units.reduce((n, u) => n + Number(u.timed !== false), 0),
    }),
    [units],
  );
  const selectedUnitId = selection.selectedUnitId;
  const { clear, setCriteria, refresh, retryNotes } = filter;
  const { menu, nameOf, conflictPanel: conflict } = laneChrome;
  const locating = Boolean(conflict);
  const selectedIds = selection.selectedUnitIds;
  // Only the batch controls need live assignment callbacks while a draft changes.
  const batchChrome =
    featureFlags.desktopInterlocutorsEnabled &&
    featureFlags.desktopTranscriptionBatchEditingEnabled &&
    selectedIds.length > 1
      ? laneChrome
      : null;
  useEffect(() => {
    if (locating) window.dispatchEvent(new Event('jieyu:show-conflicts'));
  }, [locating]);
  const manuscriptList = useMemo(() => {
    const filterSpeakers = [...(menu?.recent ?? []), ...(menu?.rest ?? [])].map((person) =>
      featureFlags.desktopInterlocutorsEnabled
        ? { ...person, name: nameOf(person.id) || person.name }
        : person,
    );
    return (
      <DesktopTranscriptionSidePane
        locale={locale}
        model={summary}
        progress={progress}
        units={visible.result ? [] : units}
        durationLabel={
          hasAudio && playbackDuration > 0 ? formatManuscriptDuration(playbackDuration) : null
        }
        segmentFilter={segmentFilterBindings(visible, filterSpeakers, {
          onCriteria: setCriteria,
          onRefresh: refresh,
          onClear: clear,
          onRetryNotes: () => void retryNotes(),
        })}
        selectionPanel={
          conflict ??
          (batchChrome && readModel ? (
            <SelectedInterlocutors
              locale={locale}
              chrome={batchChrome}
              ids={selectedIds}
              layers={readModel.layers}
              key={JSON.stringify(selectedIds)}
            />
          ) : null)
        }
        selectionCount={conflict ? 0 : selectedIds.length}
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
        onDetachRecording={
          canUnlinkRecording
            ? () => void sideActions.current.timing.detachMedia(readModel?.manuscriptId)
            : undefined
        }
      />
    );
  }, [
    selectPlaybackUnitRef,
    hasAudio,
    canUnlinkRecording,
    layerActions,
    layerRequest,
    locale,
    playbackDuration,
    readModel,
    summary,
    progress,
    selectedUnitId,
    menu,
    nameOf,
    batchChrome,
    selectedIds,
    conflict,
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
}
