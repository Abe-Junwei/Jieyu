import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { useEffect, useState, type ReactNode } from 'react';
import { ModalPanel } from '../components/ui/ModalPanel';
import { t, type Locale } from '../i18n';
import { createPortal } from 'react-dom';
import { alignmentEditorSlotId } from './desktopAlignmentDrag';
import { formatPlaybackTime } from './useDesktopTranscriptionMediaController';
import { parseTimecode, edgeRejectKind } from './desktopTranscriptionEdge';
import { edgeNotice } from './desktopTranscriptionEdgeView';
import { viewFailure } from './desktopTranscriptionViewHost';

/** Seconds typed by the user, stored as whole milliseconds. The floor is 10 ms. */
export function parseAssignTime(
  start: string,
  end: string,
): { startMs: number; endMs: number } | null {
  if (start.trim() === '' || end.trim() === '') return null;
  const milliseconds = (raw: string) =>
    raw.includes(':')
      ? parseTimecode(raw.split(':').length === 2 ? `00:${raw}` : raw)
      : Math.round(Number(raw) * 1000);
  const startMs = milliseconds(start.trim()),
    endMs = milliseconds(end.trim());
  if (startMs === null || endMs === null || !Number.isFinite(startMs) || !Number.isFinite(endMs))
    return null;
  if (
    startMs < 0 ||
    !Number.isSafeInteger(startMs) ||
    !Number.isSafeInteger(endMs) ||
    endMs - startMs < 10
  )
    return null;
  return { startMs, endMs };
}

export function DesktopTranscriptionAssignTimeDialog(props: {
  locale: Locale;
  inline?: boolean;
  unitId?: string;
  frozen?: boolean;
  previewRange?: { startMs: number; endMs: number } | null;
  onCancel: () => void;
  onSave: (startMs: number, endMs: number) => Promise<void>;
}) {
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (props.previewRange) {
      setStart(formatPlaybackTime(props.previewRange.startMs / 1000));
      setEnd(formatPlaybackTime(props.previewRange.endMs / 1000));
      setError('');
    }
  }, [props.previewRange]);
  async function save() {
    const parsed = parseAssignTime(start, end);
    if (parsed === null) {
      setError(t(props.locale, 'app.desktopTranscription.assignTimeInvalid'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      await props.onSave(parsed.startMs, parsed.endMs);
    } catch (failure) {
      const message = viewFailure(
        failure,
        failure instanceof Error && failure.message === 'edit outcome is unknown'
          ? t(props.locale, 'app.desktopTranscription.untimedUnknown')
          : edgeNotice(
              props.locale,
              edgeRejectKind(failure instanceof Error ? failure.message : ''),
              '',
            ),
      );
      setError(message);
    } finally {
      setSaving(false);
    }
  }
  const footer = (
    <>
      <PanelButton type="button" disabled={saving || props.frozen} onClick={props.onCancel}>
        {t(props.locale, 'app.desktopTranscription.cancel')}
      </PanelButton>
      <PanelButton type="button" variant="primary" disabled={saving} onClick={() => void save()}>
        {t(props.locale, 'app.desktopTranscription.assignTimeSave')}
      </PanelButton>
    </>
  );
  const fields = (
    <>
      <FormField label={t(props.locale, 'app.desktopTranscription.assignTimeStart')}>
        <input
          className="input"
          disabled={saving || props.frozen}
          value={start}
          inputMode="decimal"
          onChange={(event) => setStart(event.target.value)}
        />
      </FormField>
      <FormField label={t(props.locale, 'app.desktopTranscription.assignTimeEnd')}>
        <input
          className="input"
          disabled={saving || props.frozen}
          value={end}
          inputMode="decimal"
          onChange={(event) => setEnd(event.target.value)}
        />
      </FormField>
    </>
  );
  if (props.inline)
    return (
      <InlineAlignmentPanel unitId={props.unitId} locale={props.locale}>
        <div className="desktop-tx-alignment-fields">
          {fields}
          {footer}
          <span>{t(props.locale, 'app.desktopTranscription.assignPreview')}</span>
        </div>
        {error ? (
          <p className="dialog-field-error" role="alert">
            {error}
          </p>
        ) : null}
      </InlineAlignmentPanel>
    );
  return (
    <ModalPanel
      hideCloseButton
      isOpen
      compact
      closeDisabled={saving || props.frozen}
      className="desktop-tx-merge desktop-tx-orthography-dialog"
      bodyClassName="desktop-tx-orthography-form"
      closeLabel={t(props.locale, 'app.desktopTranscription.cancel')}
      onClose={() => {
        if (!saving && !props.frozen) props.onCancel();
      }}
      title={t(props.locale, 'app.desktopTranscription.assignTime')}
      footer={footer}
    >
      {fields}
      {error ? (
        <p className="dialog-field-error" role="alert">
          {error}
        </p>
      ) : null}
    </ModalPanel>
  );
}

function InlineAlignmentPanel(props: {
  unitId: string | undefined;
  locale: Locale;
  children: ReactNode;
}) {
  const target = props.unitId ? document.getElementById(alignmentEditorSlotId(props.unitId)) : null;
  const panel = (
    <section
      className="desktop-tx-alignment-mode"
      role="region"
      aria-label={t(props.locale, 'app.desktopTranscription.assignTime')}
    >
      {props.children}
    </section>
  );
  // Keep outcome recovery reachable if a committed unit has already left the pending queue.
  return target ? createPortal(panel, target) : panel;
}

export { useDesktopTranscriptionTiming } from './useDesktopTranscriptionTiming';
