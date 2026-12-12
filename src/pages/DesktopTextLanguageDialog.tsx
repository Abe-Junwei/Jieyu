import { useEffect, useRef, useState } from 'react';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { t, type DictKey, type Locale } from '../i18n';
import { isPendingLanguageSelection } from '../app/desktopProjectReadPageAccess';
import type { TextLanguageState } from '../app/desktopProjectReadPageAccess';
import type { FormTextSelection } from '../utils/desktopFormTextSelection';
export function DesktopTextLanguageDialog(props: {
  locale: Locale;
  state: TextLanguageState;
  selection?: FormTextSelection;
  review: boolean;
  pendingOnly?: boolean;
  readOnly: boolean;
  members: { id: string; name: string; orthography: string }[];
  busy: boolean;
  unknown: boolean;
  error: DictKey | null;
  returnFocus?: HTMLElement;
  onClose: () => void;
  onReload?: () => void;
  onSubmit: (start: number, end: number, languageId: string | null) => void;
}) {
  const { locale, state } = props;
  const first = state.ranges.find((r) =>
    props.review
      ? r.state === 'pending'
      : !props.selection || (r.start <= props.selection.start && r.end >= props.selection.end),
  );
  const [picked, setSelection] = useState({
    basis: state.basis,
    start: props.readOnly ? 0 : (props.selection?.start ?? first?.start ?? 0),
    end: props.readOnly ? state.basis.baseBody.length : (props.selection?.end ?? first?.end ?? 0),
  });
  const selection = picked.basis === state.basis ? picked : { start: 0, end: 0 };
  const [language, setLanguage] = useState(first?.languageId ?? state.defaultId);
  const editor = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    editor.current?.setSelectionRange(selection.start, selection.end);
  }, [state.basis, selection.start, selection.end]);
  const disabled = props.busy || props.unknown;
  const invalid =
    selection.start < 0 ||
    selection.end > state.basis.baseBody.length ||
    selection.end <= selection.start ||
    (props.pendingOnly === true &&
      !isPendingLanguageSelection(state.ranges, selection.start, selection.end));
  useEffect(
    () => () => {
      const target = props.returnFocus;
      if (target?.isConnected && document.activeElement === document.body)
        requestAnimationFrame(() => {
          if (document.activeElement === document.body) target.focus({ preventScroll: true });
        });
    },
    [props.returnFocus],
  );
  const name = (id: string) => props.members.find((m) => m.id === id)?.name ?? id;
  const label = (key: DictKey) => t(locale, key);
  const intersect = state.ranges.filter((r) => r.start < selection.end && r.end > selection.start);
  return (
    <ModalPanel
      isOpen
      title={label(
        props.readOnly
          ? 'app.desktopTranscription.languageDetails'
          : props.review
            ? 'app.desktopTranscription.languageReview'
            : 'app.desktopTranscription.languageTitle',
      )}
      onClose={props.onClose}
      closeDisabled={props.busy}
      className="desktop-tx-orthography-dialog"
      bodyClassName="desktop-tx-orthography-form desktop-tx-record-form desktop-tx-language-form"
      footer={
        <>
          {!props.readOnly ? (
            <PanelButton
              disabled={disabled || invalid}
              onClick={() => props.onSubmit(selection.start, selection.end, null)}
            >
              {label(
                props.review
                  ? 'app.desktopTranscription.languageUseDefault'
                  : 'app.desktopTranscription.languageClear',
              )}
            </PanelButton>
          ) : null}
          {props.error && props.onReload && !props.unknown ? (
            <PanelButton disabled={props.busy} onClick={props.onReload}>
              {label('app.desktopTranscription.recheckSelection')}
            </PanelButton>
          ) : null}
          <PanelButton disabled={props.busy} onClick={props.onClose}>
            {label(props.readOnly ? 'app.dashboard.close' : 'app.desktopTranscription.cancel')}
          </PanelButton>
          {!props.readOnly ? (
            <PanelButton
              variant="primary"
              disabled={props.busy || (!props.unknown && (invalid || !language))}
              onClick={() => props.onSubmit(selection.start, selection.end, language)}
            >
              {label(
                props.unknown
                  ? 'app.desktopTranscription.checkRecordSave'
                  : 'app.desktopTranscription.saveRecord',
              )}
            </PanelButton>
          ) : null}
        </>
      }
    >
      {props.review ? <p>{label('app.desktopTranscription.languageReviewHint')}</p> : null}
      <label>
        {label('app.desktopTranscription.languageSelection')}
        {props.review ? (
          <textarea
            value={state.basis.baseBody}
            readOnly
            rows={4}
            dir="auto"
            ref={editor}
            onSelect={(e) => {
              if (!disabled)
                setSelection({
                  basis: state.basis,
                  start: e.currentTarget.selectionStart,
                  end: e.currentTarget.selectionEnd,
                });
            }}
          />
        ) : (
          <input
            autoFocus
            readOnly
            aria-label={label('app.desktopTranscription.languageSelection')}
            value={state.basis.baseBody.slice(selection.start, selection.end)}
          />
        )}
      </label>
      {props.readOnly ? (
        <p>
          {name(language)} · {props.members.find((m) => m.id === language)?.orthography}
        </p>
      ) : (
        <label>
          {label('app.desktopTranscription.languageChoice')}
          <select
            className="desktop-tx-layer-properties-select"
            aria-label={label('app.desktopTranscription.languageChoice')}
            value={language}
            disabled={disabled}
            onChange={(e) => setLanguage(e.target.value)}
          >
            {props.members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <p>
        {label('app.desktopTranscription.layerDefaultLanguage')} · {name(state.defaultId)}
      </p>
      {props.readOnly ? (
        <p>{label('app.desktopTranscription.languageReadOnly')}</p>
      ) : (
        <p>{label('app.desktopTranscription.languageOverwrite')}</p>
      )}
      {intersect.map((r) => (
        <div key={r.id}>
          <p>
            {state.basis.baseBody.slice(r.start, r.end)} ·{' '}
            {r.languageId ? name(r.languageId) : label('app.desktopTranscription.languageReview')}
          </p>
          {r.evidence.length ? (
            <p>{label('app.desktopTranscription.languageOldEvidence')}</p>
          ) : null}
          {r.evidence.map((e) => (
            <p key={e.id}>
              {e.sourceBody.slice(e.sourceStartUtf16, e.sourceEndUtf16)} · {name(e.languageId)}
              {e.wasExplicit ? '' : ` · ${label('app.desktopTranscription.languageImplicit')}`}
            </p>
          ))}
        </div>
      ))}
      {props.unknown ? (
        <p role="status">{label('app.desktopTranscription.recordSaveUnknown')}</p>
      ) : null}
      {props.pendingOnly && invalid ? (
        <p role="status">{label('app.desktopTranscription.languagePendingSelection')}</p>
      ) : null}
      {props.error ? <p role="alert">{label(props.error)}</p> : null}
    </ModalPanel>
  );
}
