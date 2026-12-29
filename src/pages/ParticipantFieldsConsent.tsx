import { useState } from 'react';
import type { AssetCandidateView, ParticipantEvidence } from '../app/desktopProjectReadPageAccess';
import { FormDisclosure } from '../components/ui/FormDisclosure';
import { ParticipantProofPicker } from './ParticipantProofPicker';
import { useProofFiles, stamp } from './ParticipantProofChoice';
import { PanelButton } from '../components/ui/PanelButton';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { ParticipantFieldsPreview } from './ParticipantFieldsPreview';
import { useLocale } from '../i18n';
import { DraftChoice, DraftDate, DraftText } from './ParticipantFieldsControls';
import {
  choiceLabel,
  consentChoices,
  fieldLabel,
  type FieldProps,
  type Fields,
  type FieldLabel,
} from './ParticipantFieldsModel';

type ConsentProps = FieldProps & { host: DesktopReadHost; sessionId: string };

function Evidence({ host, sessionId, data, detail, error, onChange }: ConsentProps) {
  const locale = useLocale();
  const label = (key: FieldLabel) => fieldLabel(locale, key);
  const [editing, edit] = useState<number | null>(null);
  const [viewing, view] = useState<number | null>(null);
  const selected = viewing === null ? undefined : data.evidence[viewing];
  const { files, retain } = useProofFiles({ host, sessionId }, data.evidence);
  const linked = data.evidence.filter((_, index) => index !== editing);
  const current = editing === null ? undefined : data.evidence[editing];
  const hasFiles = data.evidence.some((entry) => entry.local);
  const stale = (entry: ParticipantEvidence) =>
    !!entry.local && error === 'candidate/' + entry.local.candidateId;
  const fileFor = (entry: ParticipantEvidence | undefined) =>
    entry?.local && files.get(entry.local.candidateId);
  const removed = detail.data.evidence.some(
    (original) => !data.evidence.some((entry) => entry.assetId === original.assetId),
  );
  function apply(entry: ParticipantEvidence, file?: AssetCandidateView) {
    const evidence = data.evidence.slice();
    if (editing === null) return;
    if (file) retain(file);
    evidence[editing] = entry;
    onChange({ ...data, evidence });
    edit(null);
  }
  return (
    <>
      <div className="participant-proof-header">
        <strong>{label('proof')}</strong>
        <PanelButton variant="subtle" icon="Plus" onClick={() => edit(data.evidence.length)}>
          {label('link')}
        </PanelButton>
      </div>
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
                  entry.local?.kind === 'new'
                    ? entry.local.displayName
                    : (detail.assets.find((asset) => asset.id === entry.assetId)?.label ??
                      entry.assetId);
                return (
                  <tr key={entry.assetId}>
                    <td>
                      {original}
                      {entry.local && (
                        <div className="participant-field-hint">
                          {label(entry.local.kind === 'new' ? 'pendingImport' : 'reusing')}
                        </div>
                      )}
                      {stale(entry) && (
                        <div role="alert" className="dialog-field-error">
                          {label('fileStale')}
                        </div>
                      )}
                    </td>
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
                          aria-label={label(stale(entry) ? 'reselect' : 'view') + ' · ' + original}
                          aria-invalid={stale(entry)}
                          onClick={() => (stale(entry) ? edit(i) : view(i))}
                        >
                          {label(stale(entry) ? 'reselect' : 'view')}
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
      {hasFiles && <div className="participant-field-hint">{label('pendingHint')}</div>}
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
          pending={fileFor(selected)}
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
        <ParticipantProofPicker
          host={host}
          sessionId={sessionId}
          assets={detail.assets}
          linked={linked}
          current={current}
          previous={fileFor(current)}
          expired={!!current && stale(current)}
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
        <DraftDate
          precision="day"
          label={label('consentDate')}
          value={fields.consentDate}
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
