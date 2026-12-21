import { DesktopCustomFields } from '../components/desktop/DesktopCustomFields';
import { PanelButton } from '../components/ui/PanelButton';
import { validDesktopField, validDesktopFields } from './desktopCustomFieldDraft';
import type { SplitTextPreview } from '../app/desktopProjectReadPageAccess';
import { formatPlaybackTime } from './useDesktopTranscriptionMediaController';
import { useState } from 'react';
import { ModalPanel } from '../components/ui/ModalPanel';
import { t, type Locale } from '../i18n';
import { layerLabel } from './DesktopTranscriptionLayerRows';

export function DesktopTranscriptionSplitDialog(props: {
  locale: Locale;
  disabled?: boolean;
  confirmDisabled?: boolean;
  error?: string;
  preview: SplitTextPreview;
  desktopCall: (sessionId: string, method: string, args: unknown) => Promise<unknown>;
  sessionId: string;
  retry: boolean;
  clearAlignment?: boolean | undefined;
  onCancel: () => void;
  onConfirm: (values?: Record<string, Record<string, unknown>>) => void;
}) {
  const [values, change] = useState<Record<string, Record<string, unknown>>>({});
  const defs = props.preview.missingRightFields ?? [];
  const targets = props.preview.missingRightUnits ?? [];
  const complete =
    !defs.length ||
    (targets.length > 0 &&
      targets.every(({ unitId }) => validDesktopFields(defs, values[unitId] ?? {})));
  return (
    <ModalPanel
      isOpen
      closeDisabled={props.disabled}
      bodyClassName="desktop-tx-orthography-form"
      title={t(
        props.locale,
        props.clearAlignment
          ? 'app.desktopTranscription.clearSplitTitle'
          : 'app.desktopTranscription.splitTitle',
      )}
      onClose={props.onCancel}
      footer={
        <>
          <PanelButton
            type="button"
            variant="subtle"
            disabled={props.disabled}
            onClick={props.onCancel}
          >
            {t(props.locale, 'app.desktopTranscription.cancel')}
          </PanelButton>
          <PanelButton
            type="button"
            variant="primary"
            disabled={props.confirmDisabled || (!props.retry && !complete)}
            onClick={() => props.onConfirm(defs.length ? values : undefined)}
          >
            {t(
              props.locale,
              props.retry
                ? 'app.desktopRead.leaveRetry'
                : props.clearAlignment
                  ? 'app.desktopTranscription.clearSplitAction'
                  : 'app.desktopTranscription.splitSegment',
            )}
          </PanelButton>
        </>
      }
    >
      {props.clearAlignment ? (
        <section className="desktop-tx-clear-split-impact">
          <p>{t(props.locale, 'app.desktopTranscription.clearSplitExplain')}</p>
          <ul>
            {props.preview.retainedTimes?.map((row) => (
              <li key={row.id}>
                {layerLabel(row.layerName, props.locale, row.layerId)} · {row.text || row.id}
                {' · '}
                {formatPlaybackTime((row.startMs ?? 0) / 1000)}–
                {formatPlaybackTime((row.endMs ?? 0) / 1000)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {defs.length > 0 && (
        <>
          <p className="desktop-tx-layer-delete__note">
            {t(props.locale, 'app.desktopTranscription.splitMissing')}
          </p>
          {targets.map(({ unitId, layerName, text }) => (
            <fieldset key={unitId} className="desktop-tx-split-fields" disabled={props.disabled}>
              {targets.length > 1 && (
                <legend>
                  {layerLabel(layerName, props.locale, '')}
                  {text && ' · ' + text}
                </legend>
              )}
              <DesktopCustomFields
                host={{ desktopCall: props.desktopCall }}
                sessionId={props.sessionId}
                definitions={defs}
                values={values[unitId] ?? {}}
                onChange={(next) => change((prev) => ({ ...prev, [unitId]: next }))}
                disabled={!!props.disabled}
                validationAttempt={0}
                disclosureErrors={defs
                  .filter(
                    (def) =>
                      values[unitId]?.[def.id] !== undefined &&
                      !validDesktopField(def, values[unitId]?.[def.id]),
                  )
                  .map((def) => def.id)}
                inlineErrors
              />
            </fieldset>
          ))}
        </>
      )}
      {props.error && <p role="alert">{props.error}</p>}
    </ModalPanel>
  );
}
