import { FormField } from '../components/ui/FormField';
import { useEffect, useState } from 'react';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { t, type Locale } from '../i18n';
import type { FormTextSelection } from '../utils/desktopFormTextSelection';
import type {
  SegmentFormRange,
  UnitFormEdit,
  UnitFormState,
} from '../app/desktopProjectReadPageAccess';

export type SegmentFormIntent =
  { selection: FormTextSelection; side: SegmentFormRange['side'] } | { rangeId: string };

export function DesktopSegmentFormDialog({
  locale,
  state,
  intent,
  returnFocus,
  busy,
  pending,
  error,
  onCancel,
  onReload,
  onSubmit,
}: {
  locale: Locale;
  state: UnitFormState;
  intent: SegmentFormIntent;
  returnFocus: HTMLElement | undefined;
  busy: boolean;
  pending: boolean;
  error: boolean;
  onCancel: () => void;
  onReload?: () => void;
  onSubmit: (edit: UnitFormEdit) => void;
}) {
  useEffect(() => {
    if (!returnFocus) return;
    return () => {
      requestAnimationFrame(() => {
        if (returnFocus.isConnected && document.activeElement === document.body)
          returnFocus.focus({ preventScroll: true });
      });
    };
  }, [returnFocus]);

  const existing =
    'rangeId' in intent
      ? state.ranges.find((range) => range.id === intent.rangeId)
      : state.ranges.find(
          (range) =>
            !range.needsReview &&
            range.start === intent.selection.start &&
            range.end === intent.selection.end,
        );
  const [id] = useState(() => existing?.id ?? crypto.randomUUID());
  const side = 'side' in intent ? intent.side : (existing?.side ?? 'actual');
  const [selection, setSelection] = useState(() =>
    'selection' in intent
      ? { start: intent.selection.start, end: intent.selection.end }
      : { start: existing?.start ?? 0, end: existing?.end ?? 0 },
  );
  const [other, setOther] = useState(existing?.counterpart ?? '');
  const [rechecking, setRechecking] = useState(false);
  const sourceLabel =
    side === 'actual' ? 'workspace.annotation.actualForm' : 'workspace.annotation.targetForm';
  const otherLabel =
    side === 'actual' ? 'workspace.annotation.targetForm' : 'workspace.annotation.actualForm';
  const textId = state.textId;
  const revision = state.revision;
  const disabled = busy || pending;
  const invalidSelection =
    selection.start < 0 ||
    selection.end > state.body.length ||
    selection.end <= selection.start ||
    state.ranges.some(
      (range) =>
        range.id !== id &&
        !range.needsReview &&
        selection.start < range.end &&
        selection.end > range.start,
    );
  const save = () =>
    onSubmit({
      type: 'save',
      textId,
      revision,
      id,
      ...selection,
      side,
      counterpart: other.trim() === '' ? null : other,
    });

  return (
    <ModalPanel
      hideCloseButton
      isOpen
      title={t(
        locale,
        existing?.needsReview
          ? 'app.desktopTranscription.formReview'
          : 'app.desktopTranscription.formComparison',
      )}
      onClose={onCancel}
      closeDisabled={disabled}
      className="desktop-tx-orthography-dialog"
      bodyClassName="desktop-tx-orthography-form desktop-tx-record-form"
      footer={
        <>
          {existing && (
            <PanelButton
              variant="danger"
              disabled={disabled}
              onClick={() => onSubmit({ type: 'clear', textId, revision, id })}
            >
              {t(locale, 'app.desktopTranscription.recordClear')}
            </PanelButton>
          )}
          {error && onReload ? (
            <PanelButton
              disabled={disabled}
              onClick={() => {
                setRechecking(true);
                onReload();
              }}
            >
              {t(locale, 'app.desktopTranscription.recheckSelection')}
            </PanelButton>
          ) : null}
          <PanelButton disabled={disabled} onClick={onCancel}>
            {t(locale, 'app.desktopTranscription.cancel')}
          </PanelButton>
          <PanelButton
            variant="primary"
            disabled={busy || (!pending && invalidSelection)}
            onClick={save}
          >
            {t(
              locale,
              pending
                ? 'app.desktopTranscription.checkRecordSave'
                : 'app.desktopTranscription.saveRecord',
            )}
          </PanelButton>
        </>
      }
    >
      {(existing?.needsReview || rechecking) && (
        <>
          {existing?.needsReview ? <p>{existing.selected}</p> : null}
          <FormField label={t(locale, 'app.desktopTranscription.formChooseRange')}>
            <textarea
              readOnly
              value={state.body}
              onSelect={(event) =>
                setSelection({
                  start: event.currentTarget.selectionStart,
                  end: event.currentTarget.selectionEnd,
                })
              }
            />
          </FormField>
        </>
      )}
      <FormField label={t(locale, sourceLabel)}>
        <input readOnly value={state.body.slice(selection.start, selection.end)} />
      </FormField>
      <FormField label={t(locale, otherLabel)}>
        <input
          autoFocus
          value={other}
          disabled={disabled}
          onChange={(event) => setOther(event.currentTarget.value)}
        />
      </FormField>
      {invalidSelection && (
        <p role="status">{t(locale, 'app.desktopTranscription.formInvalidSelection')}</p>
      )}
      {error || pending ? (
        <p role="status">
          {t(
            locale,
            pending
              ? 'app.desktopTranscription.recordSaveUnknown'
              : 'app.desktopTranscription.formSelectionChanged',
          )}
        </p>
      ) : null}
    </ModalPanel>
  );
}
