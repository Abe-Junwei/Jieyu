import { useEffect, useState, type ComponentProps } from 'react';
import { ModalPanel } from '../components/ui/ModalPanel';
import { t, useLocale, type Locale } from '../i18n';
import { edgeRejectKind } from './desktopTranscriptionEdge';
import { edgeNotice } from './desktopTranscriptionEdgeView';
import { viewFailure } from './desktopTranscriptionViewHost';

/** Seconds typed by the user, stored as whole milliseconds. The floor is 10 ms. */
export function parseAssignTime(
  start: string,
  end: string,
): { startMs: number; endMs: number } | null {
  if (start.trim() === '' || end.trim() === '') return null;
  const startSec = Number(start);
  const endSec = Number(end);
  if (!Number.isFinite(startSec) || !Number.isFinite(endSec)) return null;
  const startMs = Math.round(startSec * 1000);
  const endMs = Math.round(endSec * 1000);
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
      setStart(String(props.previewRange.startMs / 1000));
      setEnd(String(props.previewRange.endMs / 1000));
      setError('');
    }
  }, [props.previewRange]);
  const Panel = props.inline ? InlineAlignmentPanel : ModalPanel;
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
      setError(
        viewFailure(
          failure,
          failure instanceof Error && failure.message === 'edit outcome is unknown'
            ? t(props.locale, 'app.desktopTranscription.untimedUnknown')
            : edgeNotice(
                props.locale,
                edgeRejectKind(failure instanceof Error ? failure.message : ''),
                '',
              ),
        ),
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <Panel
      isOpen
      closeDisabled={saving || props.frozen}
      compact
      className="desktop-tx-merge desktop-tx-orthography-dialog"
      bodyClassName="desktop-tx-orthography-form"
      closeLabel={t(props.locale, 'app.desktopTranscription.cancel')}
      onClose={() => {
        if (!saving && !props.frozen) props.onCancel();
      }}
      title={t(props.locale, 'app.desktopTranscription.assignTime')}
      footer={
        <>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={saving || props.frozen}
            onClick={props.onCancel}
          >
            {t(props.locale, 'app.desktopTranscription.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={saving}
            onClick={() => void save()}
          >
            {t(props.locale, 'app.desktopTranscription.assignTimeSave')}
          </button>
        </>
      }
    >
      <label>
        {t(props.locale, 'app.desktopTranscription.assignTimeStart')}
        <input
          disabled={saving || props.frozen}
          value={start}
          inputMode="decimal"
          onChange={(event) => setStart(event.target.value)}
        />
      </label>
      <label>
        {t(props.locale, 'app.desktopTranscription.assignTimeEnd')}
        <input
          disabled={saving || props.frozen}
          value={end}
          inputMode="decimal"
          onChange={(event) => setEnd(event.target.value)}
        />
      </label>
      {error ? <p role="alert">{error}</p> : null}
    </Panel>
  );
}

function InlineAlignmentPanel(props: ComponentProps<typeof ModalPanel>) {
  return (
    <section
      className="desktop-tx-alignment-mode"
      role="region"
      aria-label={typeof props.title === 'string' ? props.title : undefined}
    >
      <h3>{props.title}</h3>
      <p>{t(useLocale(), 'app.desktopTranscription.assignPreview')}</p>
      <div className={props.bodyClassName}>{props.children}</div>
      <div className="desktop-tx-untimed-actions">{props.footer}</div>
    </section>
  );
}

export { useTranscriptionTiming } from './useDesktopTranscriptionTiming';
