import type { useDesktopTranscriptionSelectionController } from './useDesktopTranscriptionSelectionController';
import type { useDesktopProjectReadController } from './useDesktopProjectReadController';
import type { useDesktopTranscriptionVideoPlayback } from './useDesktopTranscriptionVideoPlayback';
import type { useDesktopWorkspaceTextDraft } from './useDesktopWorkspaceTextDraft';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { useDesktopTranscriptionLaneController } from './useDesktopTranscriptionLaneController';

export function useWorkspaceSpeakerLanes(
  viewScope: string,
  read: ReturnType<typeof useDesktopProjectReadController>,
  host: DesktopReadHost | null,
  selection: ReturnType<typeof useDesktopTranscriptionSelectionController>,
  playback: ReturnType<typeof useDesktopTranscriptionVideoPlayback>,
  points: { clearSelection: () => void },
  oral: { leave: (go: () => void) => void },
  draft: ReturnType<typeof useDesktopWorkspaceTextDraft>['draft'],
  setFinishBodyEditFor: (ids: string[]) => void,
) {
  return useDesktopTranscriptionLaneController({
    selectUnits: selection.selectUnits,
    viewScope,
    sessionId: read.sessionId,
    desktopCall: host?.desktopCall,
    manuscriptId: read.model?.manuscriptId ?? null,
    layers: read.model?.layers,
    selectedUnitId: selection.selectedUnitId,
    selectUnit: (unit) => {
      points.clearSelection();
      if (playback.isPlaying) playback.togglePlayback();
      playback.centerUnit({ ...unit, text: '' });
      selection.selectUnit(unit, undefined, undefined, false);
      playback.seekTo(unit.startTime);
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
}
