import { useState } from 'react';
import type { ParticipantEvidence } from '../app/desktopProjectReadPageAccess';
import { FormDisclosure } from '../components/ui/FormDisclosure';
import { FormField } from '../components/ui/FormField';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { ParticipantFieldsPreview } from './ParticipantFieldsPreview';
import { t, useLocale } from '../i18n';
import { formatPlaybackTime } from './desktopPlaybackPreferences';
import { parseTimecode } from './desktopTranscriptionEdge';
import { DraftChoice, DraftText } from './ParticipantFieldsControls';
import {
  choiceLabel,
  consentChoices,
  fieldLabel,
  type FieldProps,
  type Fields,
  type FieldLabel,
} from './ParticipantFieldsModel';

function stamp(value: number | null | undefined) {
  return value == null ? '' : formatPlaybackTime(value / 1000);
}
function ProofPicker({
  assets,
  current,
  onApply,
  onClose,
}: {
  assets: FieldProps['detail']['assets'];
  current: ParticipantEvidence | undefined;
  onApply: (entry: ParticipantEvidence) => void;
  onClose: () => void;
}) {
  const locale = useLocale();
  const label = (key: FieldLabel) => fieldLabel(locale, key);
  const [assetId, select] = useState(current?.assetId ?? '');
  const [start, setStart] = useState(stamp(current?.startMs));
  const [end, setEnd] = useState(stamp(current?.endMs));
  const [confirmed, setConfirmed] = useState(false);
  const linking = !!assetId && assetId !== current?.assetId;
  const asset = assets.find((option) => option.id === assetId);
  const startMs = parseTimecode(start);
  const endMs = parseTimecode(end);
  const invalid =
    !!(start || end) &&
    (startMs === null ||
      endMs === null ||
      endMs <= startMs ||
      asset?.durationMs == null ||
      endMs > asset.durationMs);
  const canApply = !!asset && !invalid && (!linking || confirmed);
  return (
    <ModalPanel
      isOpen
      hideCloseButton
      onClose={onClose}
      title={label('linkTitle')}
      closeLabel={t(locale, 'app.dashboard.close')}
      className="desktop-creation-dialog"
      titleClassName="creation-dialog-title"
      headerClassName="creation-dialog-header"
      bodyClassName="creation-dialog-body"
      footerClassName="creation-dialog-footer"
      footer={
        <>
          <PanelButton onClick={onClose}>{t(locale, 'app.dashboard.cancel')}</PanelButton>
          <PanelButton
            variant="primary"
            disabled={!canApply}
            onClick={() =>
              asset && canApply && onApply({ assetId, sha256: asset.sha256, startMs, endMs })
            }
          >
            {label('apply')}
          </PanelButton>
        </>
      }
    >
      <FormField label={label('original')}>
        <select
          value={assetId}
          onChange={(e) => {
            select(e.target.value);
            setConfirmed(false);
            setStart('');
            setEnd('');
          }}
        >
          <option value="">—</option>
          {assets.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </FormField>
      {asset?.durationMs != null && (
        <>
          <div className="participant-field-hint">{label('rangeHint')}</div>
          <DraftText
            label={label('start')}
            value={start}
            placeholder={stamp(0)}
            onChange={(value) => setStart(value ?? '')}
          />
          <DraftText
            label={label('end')}
            value={end}
            placeholder={stamp(asset.durationMs)}
            onChange={(value) => setEnd(value ?? '')}
            error={invalid ? 'rangeError' : undefined}
          />
        </>
      )}
      <div className="participant-field-hint">{label('proofHint')}</div>
      {linking && (
        <label className="panel-checkbox participant-proof-confirm">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          {label('proofConfirm')}
        </label>
      )}
    </ModalPanel>
  );
}

type ConsentProps = FieldProps & { host: DesktopReadHost; sessionId: string };

function Evidence({ host, sessionId, data, detail, onChange }: ConsentProps) {
  const locale = useLocale();
  const label = (key: FieldLabel) => fieldLabel(locale, key);
  const [editing, edit] = useState<number | null>(null);
  const [viewing, view] = useState<number | null>(null);
  const selected = viewing === null ? undefined : data.evidence[viewing];
  const assets = detail.assets.filter(
    (asset) =>
      !data.evidence.some((entry, index) => index !== editing && entry.assetId === asset.id),
  );
  const removed = detail.data.evidence.some(
    (original) => !data.evidence.some((entry) => entry.assetId === original.assetId),
  );
  function apply(entry: ParticipantEvidence) {
    const evidence = data.evidence.slice();
    if (editing === null) return;
    evidence[editing] = entry;
    onChange({ ...data, evidence });
    edit(null);
  }
  return (
    <>
      <div className="participant-proof-header">
        <strong>{label('proof')}</strong>
        <PanelButton
          variant="subtle"
          icon="Plus"
          disabled={!assets.length}
          onClick={() => edit(data.evidence.length)}
        >
          {label('link')}
        </PanelButton>
      </div>
      {!assets.length && (
        <div className="participant-field-hint">
          {label(detail.assets.length ? 'allLinked' : 'noAsset')}
        </div>
      )}
      {data.evidence.length > 0 && (
        <div className="participant-proof-list">
          <table>
            <thead>
              <tr>
                <th>{label('original')}</th>
                <th>{label('range')}</th>
                <th>{label('actions')}</th>
              </tr>
            </thead>
            <tbody>
              {data.evidence.map((entry, i) => {
                const original =
                  detail.assets.find((asset) => asset.id === entry.assetId)?.label ?? entry.assetId;
                return (
                  <tr key={entry.assetId}>
                    <td>{original}</td>
                    <td>
                      {entry.startMs === null
                        ? label('whole')
                        : stamp(entry.startMs) + ' – ' + stamp(entry.endMs)}
                    </td>
                    <td>
                      <div className="participant-proof-actions">
                        <PanelButton
                          size="compact"
                          variant="subtle"
                          aria-label={label('view') + ' · ' + original}
                          onClick={() => view(i)}
                        >
                          {label('view')}
                        </PanelButton>
                        <PanelButton
                          size="compact"
                          variant="subtle"
                          aria-label={label('unlink') + ' · ' + original}
                          onClick={() =>
                            onChange({
                              ...data,
                              evidence: data.evidence.filter((item) => item !== entry),
                            })
                          }
                        >
                          {label('unlink')}
                        </PanelButton>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {removed && (
        <div role="status" className="participant-field-hint">
          {label(data.evidence.length === 0 ? 'proofReview' : 'proofKept')}
        </div>
      )}
      {selected && (
        <ParticipantFieldsPreview
          key={JSON.stringify([sessionId, selected.assetId])}
          host={host}
          sessionId={sessionId}
          entry={selected}
          original={detail.assets.find(
            (item) => item.id === selected.assetId && item.sha256 === selected.sha256,
          )}
          onClose={() => view(null)}
          onEdit={() => {
            edit(viewing);
            view(null);
          }}
        />
      )}
      {editing !== null && (
        <ProofPicker
          assets={assets}
          current={data.evidence[editing]}
          onApply={apply}
          onClose={() => edit(null)}
        />
      )}
    </>
  );
}
export function ParticipantConsent(props: ConsentProps) {
  const { data, error, onChange } = props;
  const locale = useLocale();
  const label = (key: FieldLabel) => fieldLabel(locale, key);
  const fields = data.fields;
  const update = (patch: Fields) => onChange({ ...data, fields: { ...fields, ...patch } });
  return (
    <FormDisclosure
      title={label('consent')}
      caption={choiceLabel(locale, consentChoices, fields.consentStatus)}
    >
      <div className="participant-field-hint">{label('consentHint')}</div>
      <div className="form-grid">
        <DraftChoice
          label={label('consentStatus')}
          choices={consentChoices}
          value={fields.consentStatus}
          onChange={(value) =>
            update({ consentStatus: consentChoices.find((choice) => choice === value) ?? null })
          }
        />
        <DraftChoice
          label={label('consentMethod')}
          choices={['oral', 'written', 'digital', 'other']}
          value={fields.consentMethod}
          onChange={(consentMethod) => update({ consentMethod })}
        />
        <DraftText
          label={label('consentDate')}
          value={fields.consentDate}
          placeholder="YYYY-MM-DD"
          error={error === 'consentDate' ? 'dateError' : undefined}
          onChange={(consentDate) => update({ consentDate })}
        />
      </div>
      <Evidence {...props} />
      <DraftText
        label={label('consentConditions')}
        multiline
        value={fields.consentConditions}
        onChange={(consentConditions) => update({ consentConditions })}
      />
      <DraftText
        label={label('consentNote')}
        multiline
        value={fields.consentNote}
        onChange={(consentNote) => update({ consentNote })}
      />
    </FormDisclosure>
  );
}
