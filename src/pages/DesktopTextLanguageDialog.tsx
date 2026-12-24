import { useLanguageFilter } from '../components/desktop/useLanguageFilter';
import { FormField } from '../components/ui/FormField';
import { useEffect, useRef, useState } from 'react';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { t, type DictKey, type Locale } from '../i18n';
import {
  isPendingLanguageSelection,
  type TextLanguageState,
} from '../app/desktopProjectReadPageAccess';
import type { FormTextSelection } from '../utils/desktopFormTextSelection';
export function DesktopTextLanguageDialog(props: {
  locale: Locale;
  state: TextLanguageState;
  selection?: FormTextSelection;
  review: boolean;
  reselect?: boolean;
  pendingOnly?: boolean;
  readOnly: boolean;
  members: {
    id: string;
    name: string;
    shown?: string;
    aliases?: readonly string[];
    orthography: string;
  }[];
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
  const [selection, setSelection] = useState({
    start: props.readOnly || props.reselect ? 0 : (props.selection?.start ?? first?.start ?? 0),
    end: props.readOnly
      ? state.basis.baseBody.length
      : props.reselect
        ? 0
        : (props.selection?.end ?? first?.end ?? 0),
  });
  const [language, setLanguage] = useState(first?.languageId ?? state.defaultId);
  const editor = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    editor.current?.setSelectionRange(selection.start, selection.end);
  }, [state.basis.baseTextId, selection.start, selection.end]);
  const disabled = props.busy || props.unknown;
  const filter = useLanguageFilter(
    props.members.map((row) => ({ ...row, label: row.name })),
    disabled,
  );
  const invalid =
    selection.start < 0 ||
    selection.end > state.basis.baseBody.length ||
    selection.end <= selection.start ||
    (props.pendingOnly &&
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
  const member = (id: string) => props.members.find((m) => m.id === id);
  const name = (id: string) => member(id)?.shown ?? member(id)?.name ?? id;
  const label = (key: DictKey) => t(locale, key);
  const intersect = state.ranges.filter((r) => r.start < selection.end && r.end > selection.start);
  const choiceLabel = label('app.desktopTranscription.languageSet');
  const showExisting = !props.readOnly && !props.review && !invalid && intersect.length > 0;
  const evidence = intersect.flatMap((r) => r.evidence);
  const originalForms = evidence.length > 0 && (
    <ul className="desktop-tx-language-evidence">
      {evidence.map((e) => (
        <li key={e.id}>
          <small>{label('app.desktopTranscription.languageOriginalForm')}</small>{' '}
          <bdi>{e.sourceBody.slice(e.sourceStartUtf16, e.sourceEndUtf16)}</bdi>
          {' · '}
          <small>{label('app.desktopTranscription.languageChoice')}</small>{' '}
          <strong>{name(e.languageId)}</strong>
        </li>
      ))}
    </ul>
  );
  return (
    <ModalPanel
      hideCloseButton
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
      {...(props.review && { footerClassName: 'desktop-tx-language-footer' })}
      footer={
        <>
          {!props.readOnly ? (
            <PanelButton
              className={props.review ? 'desktop-tx-language-default-action' : undefined}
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
      <div className="desktop-tx-language-selection">
        <label className="dialog-field">
          <span className="dialog-field-label">
            {label('app.desktopTranscription.languageSelection')}
          </span>
          {props.review ? (
            <textarea
              value={state.basis.baseBody}
              readOnly
              rows={2}
              dir="auto"
              ref={editor}
              onSelect={(e) => {
                if (!disabled)
                  setSelection({
                    start: e.currentTarget.selectionStart,
                    end: e.currentTarget.selectionEnd,
                  });
              }}
            />
          ) : (
            <textarea
              autoFocus
              className="desktop-tx-language-excerpt"
              dir="auto"
              rows={1}
              readOnly
              aria-label={label('app.desktopTranscription.languageSelection')}
              value={state.basis.baseBody.slice(selection.start, selection.end)}
            />
          )}
        </label>
        {props.review ? originalForms : null}
      </div>
      {showExisting ? (
        <div className="desktop-tx-language-existing">
          <strong>{label('app.desktopTranscription.languageExistingSelection')}</strong>
          <ul className="desktop-tx-language-evidence">
            {intersect.map((r) => (
              <li key={r.id}>
                <bdi>
                  {state.basis.baseBody.slice(
                    Math.max(r.start, selection.start),
                    Math.min(r.end, selection.end),
                  )}
                </bdi>
                {' · '}
                {r.languageId
                  ? name(r.languageId)
                  : label('app.desktopTranscription.languageReview')}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {!props.readOnly && filter.search}
      {props.readOnly ? (
        <p>
          {name(language)} · {props.members.find((m) => m.id === language)?.orthography}
        </p>
      ) : (
        <FormField className="desktop-tx-language-choice" label={choiceLabel}>
          <select
            className="input select-caret desktop-tx-layer-properties-select"
            aria-label={choiceLabel}
            value={language}
            disabled={disabled}
            onChange={(e) => setLanguage(e.target.value)}
          >
            {props.members
              .filter((m) => filter.visible(m.id, language))
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.id === state.defaultId
                    ? ` · ${label('app.desktopTranscription.layerDefaultLanguage')}`
                    : ''}
                </option>
              ))}
          </select>
        </FormField>
      )}
      {props.readOnly ? (
        <>
          <p>
            {label('app.desktopTranscription.layerDefaultLanguage')} · {name(state.defaultId)}
          </p>
          <p>{label('app.desktopTranscription.languageReadOnly')}</p>
        </>
      ) : showExisting ? (
        <p className="desktop-tx-language-scope">
          {label('app.desktopTranscription.languageOverwrite')}
        </p>
      ) : null}
      {props.readOnly && !props.review ? (
        <>
          {intersect.map((r) => (
            <p key={r.id}>
              {state.basis.baseBody.slice(r.start, r.end)} ·{' '}
              {r.languageId ? name(r.languageId) : label('app.desktopTranscription.languageReview')}
            </p>
          ))}
          {originalForms}
        </>
      ) : null}
      {props.unknown ? (
        <p role="status">{label('app.desktopTranscription.recordSaveUnknown')}</p>
      ) : null}
      {props.error ? <p role="alert">{label(props.error)}</p> : null}
    </ModalPanel>
  );
}
