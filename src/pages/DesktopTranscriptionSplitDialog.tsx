import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { DesktopTextLanguagePreview } from '../components/desktop/DesktopTextLanguagePreview';
import type { SplitTextPreview, FormalCut } from '../app/desktopProjectReadPageAccess';
import { SplitRecordFields } from './DesktopRecordTransformFields';
import type { SplitRecordChoice } from '../app/desktopProjectReadPageAccess';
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
  activeLayerId: string;
  cutIndex: number;
  untimed?: boolean;
  clearAlignment?: boolean | undefined;
  onCancel: () => void;
  onConfirm: (
    cuts: FormalCut[],
    childSplitIndex?: number,
    recordChoices?: SplitRecordChoice[],
    recipientSide?: SplitRecordChoice['side'],
  ) => void;
}) {
  const [recipientSide, chooseRecipient] = useState<SplitRecordChoice['side']>();
  const records = props.preview.recordFields ?? [];
  const [recordSides, setRecordSides] = useState<SplitRecordChoice['side'][]>([]);
  const [childBoundary, setChildBoundary] = useState<string>('');
  const missingRecordSide =
    (!!props.preview.recipientSelection && !recipientSide) ||
    records.some((_, index) => !recordSides[index]);
  const children = props.untimed ? (props.preview.children ?? []) : [];
  const [cuts, setCuts] = useState<Record<string, string>>({
    [props.activeLayerId]: String(props.cutIndex),
  });
  const invalid = props.preview.layers.some((row) => {
    const value = cuts[row.layerId] ?? '';
    return value !== '' && (!/^\d+$/.test(value) || Number(value) > row.body.length);
  });
  const conflict = props.preview.layers.some(
    (row) => row.draft !== null && (row.baseBody !== row.body || row.draftNeedsReview),
  );
  return (
    <ModalPanel
      hideCloseButton
      isOpen
      compact
      className="desktop-tx-orthography-dialog"
      bodyClassName="desktop-tx-orthography-form"
      title={t(
        props.locale,
        props.clearAlignment
          ? 'app.desktopTranscription.clearSplitTitle'
          : 'app.desktopTranscription.splitTitle',
      )}
      closeLabel={t(props.locale, 'app.desktopTranscription.cancel')}
      onClose={props.onCancel}
      closeDisabled={props.disabled}
      footer={
        <>
          <PanelButton disabled={props.disabled} autoFocus type="button" onClick={props.onCancel}>
            {t(props.locale, 'app.desktopTranscription.cancel')}
          </PanelButton>
          <PanelButton
            type="button"
            variant="primary"
            disabled={
              props.confirmDisabled ||
              invalid ||
              conflict ||
              (!props.disabled && missingRecordSide) ||
              (children.length > 0 && childBoundary === '')
            }
            onClick={() =>
              props.onConfirm(
                props.preview.layers.map((row) => ({
                  layerId: row.layerId,
                  cutIndex: cuts[row.layerId] ? Number(cuts[row.layerId]) : row.body.length,
                })),
                children.length ? Number(childBoundary) : undefined,
                records.length === 0
                  ? undefined
                  : records.flatMap(({ unitId, layerId, field }, index) => {
                      const side = recordSides[index];
                      return side ? [{ unitId, layerId, field, side }] : [];
                    }),
                recipientSide,
              )
            }
          >
            {t(
              props.locale,
              props.clearAlignment
                ? 'app.desktopTranscription.clearSplitAction'
                : 'app.desktopTranscription.splitTitle',
            )}
          </PanelButton>
        </>
      }
    >
      {missingRecordSide && (
        <p role="status">{t(props.locale, 'app.desktopTranscription.splitChooseRecordSide')}</p>
      )}
      {props.preview.recipientSelection && (
        <FormField label={t(props.locale, 'workspace.annotation.addressee')}>
          <select
            disabled={props.disabled}
            value={recipientSide ?? ''}
            onChange={(e) => {
              const value = e.target.value;
              if (value === 'left' || value === 'right' || value === 'both') chooseRecipient(value);
            }}
          >
            <option value="" disabled>
              {t(props.locale, 'app.desktopTranscription.recordChoose')}
            </option>
            <option value="left">
              {t(props.locale, 'app.desktopTranscription.splitChildLeft')}
            </option>
            <option value="right">
              {t(props.locale, 'app.desktopTranscription.splitChildRight')}
            </option>
            <option value="both">
              {t(props.locale, 'app.desktopTranscription.splitRecordBoth')}
            </option>
          </select>
        </FormField>
      )}
      <SplitRecordFields
        locale={props.locale}
        fields={records}
        values={recordSides}
        setValue={(index, side) =>
          setRecordSides((previous) => {
            const next = [...previous];
            next[index] = side;
            return next;
          })
        }
        disabled={props.disabled === true}
        layerNames={Object.fromEntries([
          ...(props.preview.retainedTimes ?? []).map(({ layerId, layerName }) => [
            layerId,
            layerName,
          ]),
          ...props.preview.layers.map(({ layerId, name }) => [layerId, name]),
        ])}
      />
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
      <fieldset className="desktop-tx-split-fields" disabled={props.disabled}>
        {props.preview.layers.map((row) => (
          <section key={row.layerId}>
            <h3>{layerLabel(row.name, props.locale, row.layerId)}</h3>
            <FormField label={t(props.locale, 'app.desktopTranscription.officialText')}>
              <input readOnly value={row.body} />
            </FormField>
            {row.draft === null ? null : (
              <FormField label={t(props.locale, 'app.desktopTranscription.unsavedDraft')}>
                <input readOnly value={row.draft} />
              </FormField>
            )}
            <FormField label={t(props.locale, 'app.desktopTranscription.splitPoint')}>
              <input
                type="number"
                min={0}
                max={row.body.length}
                step={1}
                value={cuts[row.layerId] ?? ''}
                onChange={(event) =>
                  setCuts((current) => ({ ...current, [row.layerId]: event.target.value }))
                }
              />
            </FormField>
            {row.languageRanges?.length
              ? (
                  [
                    [
                      'app.desktopTranscription.languageSplitLeft',
                      0,
                      Number(cuts[row.layerId] ?? row.body.length),
                    ],
                    [
                      'app.desktopTranscription.languageSplitRight',
                      Number(cuts[row.layerId] ?? row.body.length),
                      row.body.length,
                    ],
                  ] as const
                ).map(([label, from, to]) => (
                  <DesktopTextLanguagePreview
                    key={label}
                    label={t(props.locale, label)}
                    original={row.body}
                    body={row.body}
                    ranges={row.languageRanges!}
                    forms={row.formRanges}
                    names={row.languageNames ?? {}}
                    defaultId={row.defaultLanguageId ?? ''}
                    locale={props.locale}
                    from={from}
                    to={to}
                  />
                ))
              : null}
          </section>
        ))}
        {children.length ? (
          <section>
            <FormField label={t(props.locale, 'app.desktopTranscription.childSplitBoundary')}>
              <select
                value={childBoundary}
                onChange={(event) => setChildBoundary(event.target.value)}
              >
                <option value="">
                  {t(props.locale, 'app.desktopTranscription.childSplitChoose')}
                </option>
                {Array.from({ length: children.length + 1 }, (_, i) => (
                  <option key={i} value={i}>
                    {i} / {children.length}
                  </option>
                ))}
              </select>
            </FormField>
            <ol>
              {children.map((child, i) => (
                <li key={child.id}>
                  {childBoundary === ''
                    ? ''
                    : t(
                        props.locale,
                        i < Number(childBoundary)
                          ? 'app.desktopTranscription.splitChildLeft'
                          : 'app.desktopTranscription.splitChildRight',
                      )}
                  : {child.text || child.id}
                </li>
              ))}
            </ol>
          </section>
        ) : null}
      </fieldset>
      {props.error ? (
        <p className="panel-feedback panel-feedback--error" role="alert">
          {props.error}
        </p>
      ) : null}
      <p>
        {t(
          props.locale,
          conflict
            ? 'app.desktopTranscription.draftConflict'
            : 'app.desktopTranscription.splitDraftKept',
        )}
      </p>
    </ModalPanel>
  );
}
