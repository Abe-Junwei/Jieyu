import { useDraftSelector } from '../desktop/useDesktopDraftChannel';
import type { Locale } from '../i18n';
import type { useDesktopDraftGuard } from '../desktop/useDesktopDraftGuard';
import type { TextSaveResult } from '../desktop/desktopTextDraft';
import { DesktopTranscriptionStatusBar } from '../components/transcription/DesktopTranscriptionStatusBar';
import { DesktopDraftLeaveDialog } from './DesktopDraftLeaveDialog';
import { DesktopTranscriptionDraftConflictDialog } from './DesktopTranscriptionDraftConflictDialog';

export function DesktopTranscriptionFeedback(props: {
  locale: Locale;
  draft: ReturnType<typeof useDesktopDraftGuard>;
  outcome: TextSaveResult | undefined;
  manuscriptId: string | null;
  index: number;
  total: number;
  selectedCount: number;
  hint: string | null;
}) {
  const { locale, draft, outcome } = props;
  const pending = useDraftSelector(draft.source, () => draft.pending);
  const saving = useDraftSelector(draft.source, () => draft.saving);
  const status = saving
    ? 'saving'
    : draft.conflict
      ? 'conflict'
      : draft.unknown
        ? 'unknown'
        : outcome === 'refresh-failed'
          ? outcome
          : pending
            ? (outcome ?? 'pending')
            : 'saved';
  return (
    <>
      {props.manuscriptId ? (
        <DesktopTranscriptionStatusBar
          locale={locale}
          status={status}
          index={props.index}
          total={props.total}
          selectedCount={props.selectedCount}
          hint={props.hint}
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
          saving={saving}
          canRetry={draft.canRetry}
          onRetry={draft.retry}
          onDiscard={draft.discard}
          onStay={draft.stay}
        />
      )}
    </>
  );
}
