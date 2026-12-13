import { DesktopHistoryEntry } from './DesktopHistoryEntry';
import { featureFlags } from '../ai/config/featureFlags';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { useDesktopProjectReadController } from './useDesktopProjectReadController';
import type { Locale } from '../i18n';
import type { useDesktopDraftGuard } from '../desktop/useDesktopDraftGuard';
import type { TextSaveResult } from '../desktop/desktopTextDraft';
import type { DesktopProjectRead } from '../app/desktopProjectReadPageAccess';
import type {
  DesktopPlaybackUnit,
  useDesktopTranscriptionMediaController,
} from './useDesktopTranscriptionMediaController';
import { selectionRow } from './desktopTranscriptionSpeakerFilter';
import { DesktopTranscriptionStatusBar } from '../components/transcription/DesktopTranscriptionStatusBar';
import { DesktopDraftLeaveDialog } from './DesktopDraftLeaveDialog';
import { DesktopTranscriptionDraftConflictDialog } from './DesktopTranscriptionDraftConflictDialog';

export function DesktopTranscriptionFeedback(props: {
  locale: Locale;
  host: DesktopReadHost;
  read: Pick<
    ReturnType<typeof useDesktopProjectReadController>,
    'sessionId' | 'historyManuscriptId' | 'refresh'
  >;
  playback: Pick<
    ReturnType<typeof useDesktopTranscriptionMediaController>,
    'isPlaying' | 'togglePlayback'
  >;
  prepareHistory: (show: () => void) => void;
  draft: ReturnType<typeof useDesktopDraftGuard>;
  outcome: TextSaveResult | undefined;
  model: DesktopProjectRead | null;
  units: readonly DesktopPlaybackUnit[];
  selectedUnitId: string | null;
  selectedCount: number;
  hasAudio: boolean;
  playbackSeconds: number;
  hint: string | null;
}) {
  const { locale, draft, outcome, host, read, playback, prepareHistory } = props;
  const historyId = props.model?.manuscriptId ?? read.historyManuscriptId;
  const historyEntry =
    featureFlags.desktopOperationHistoryV1Enabled && read.sessionId && historyId ? (
      <DesktopHistoryEntry
        key={read.sessionId}
        host={host}
        sessionId={read.sessionId}
        scopeId={`manuscript/${historyId}`}
        prepare={(show) =>
          prepareHistory(() => {
            if (playback.isPlaying) playback.togglePlayback();
            show();
          })
        }
        refresh={read.refresh}
      />
    ) : null;

  const units =
    props.selectedUnitId === null
      ? props.units
      : selectionRow(props.selectedUnitId, props.units, props.model?.layers, props);
  const status = draft.saving
    ? 'saving'
    : draft.conflict
      ? 'conflict'
      : draft.unknown
        ? 'unknown'
        : outcome === 'refresh-failed'
          ? outcome
          : draft.pending
            ? (outcome ?? 'pending')
            : 'saved';
  return (
    <>
      {props.model?.manuscriptId || historyEntry ? (
        <DesktopTranscriptionStatusBar
          locale={locale}
          status={status}
          index={units.findIndex((unit) => unit.id === props.selectedUnitId) + 1}
          total={units.length}
          selectedCount={props.selectedCount}
          hint={props.hint}
          endAction={historyEntry}
          onRetry={() => void draft.commit()}
        />
      ) : null}
      <DesktopTranscriptionDraftConflictDialog
        locale={locale}
        conflict={draft.conflict}
        onDiscard={draft.discard}
        onResolve={draft.resolveConflict}
      />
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
    </>
  );
}
