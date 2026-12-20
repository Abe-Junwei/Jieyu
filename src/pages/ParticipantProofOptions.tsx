import { t, useLocale } from '../i18n';
import type { AssetCandidateView, ParticipantEvidence } from '../app/desktopProjectReadPageAccess';
import { DraftText } from './ParticipantFieldsControls';
import { fieldLabel, type FieldLabel } from './ParticipantFieldsModel';
import { stamp, type Choice, type Original } from './ParticipantProofChoice';

type Options = {
  choice: Choice;
  update: (patch: Partial<Choice>) => void;
};

export function ProofOptions({
  choice,
  update,
  duration,
  invalid,
  confirm,
}: Options & {
  duration: number | null | undefined;
  invalid: boolean;
  confirm: boolean;
}) {
  const locale = useLocale();
  const label = (key: FieldLabel) => fieldLabel(locale, key);
  return (
    <>
      {!choice.file && duration == null && (
        <div className="participant-field-hint">
          {label('scope')} · {label('whole')}
        </div>
      )}
      {duration != null && (
        <>
          <div className="participant-field-hint">
            {label('rangeHint')} {label('duration')} {stamp(duration)}
          </div>
          <div className="participant-proof-times">
            <DraftText
              label={label('start')}
              value={choice.start}
              placeholder={stamp(0)}
              onChange={(value) => update({ start: value ?? '' })}
            />
            <DraftText
              label={label('end')}
              value={choice.end}
              placeholder={stamp(duration)}
              onChange={(value) => update({ end: value ?? '' })}
              error={invalid ? 'rangeError' : undefined}
            />
          </div>
        </>
      )}
      <div className="participant-field-hint participant-proof-note">{label('proofHint')}</div>
      {confirm && (
        <label className="panel-checkbox participant-proof-confirm">
          <input
            type="checkbox"
            checked={choice.confirmed}
            onChange={(e) => update({ confirmed: e.target.checked })}
          />
          {label('proofConfirm')}
        </label>
      )}
    </>
  );
}

export function ProofDuplicates({
  file,
  assets,
  choice,
  update,
  linked,
}: Options & {
  file: AssetCandidateView;
  assets: Original[];
  linked: ParticipantEvidence[];
}) {
  const locale = useLocale();
  const label = (key: FieldLabel) => fieldLabel(locale, key);
  const multiple = file.duplicates.length > 1;
  const format = file.mimeType.split('/')[1]?.toUpperCase();
  const medium = file.mimeType.startsWith('video/')
    ? 'video'
    : file.kind === 'audio'
      ? 'audio'
      : null;
  return (
    <>
      <strong>{label(multiple ? 'duplicates' : 'duplicate')}</strong>
      {file.duplicates.map((row) => {
        const asset = assets.find((item) => item.id === row.id && item.sha256 === file.sha256);
        const used = linked.some((entry) => entry.assetId === row.id);
        return (
          <div key={row.id} className="participant-proof-match">
            {multiple ? (
              <label className="panel-checkbox">
                <input
                  type="radio"
                  name="proof-duplicate"
                  checked={choice.id === row.id}
                  disabled={!asset || used}
                  onChange={() => update({ id: row.id })}
                />
                {row.display_name}
              </label>
            ) : (
              <strong>{row.display_name}</strong>
            )}
            {asset?.durationMs != null && (
              <div>
                {medium && format
                  ? [t(locale, `app.assets.${medium}`), format, stamp(asset.durationMs)].join(' · ')
                  : label('duration') + ' · ' + stamp(asset.durationMs)}
              </div>
            )}
            <div>
              {label('sourceLabel')} · {row.source_text || label('notStated')}
            </div>
            <div>
              {label('licenseLabel')} · {row.license_text || label('notStated')}
            </div>
            {(used || !asset) && <div>{label(used ? 'linked' : 'fileStale')}</div>}
          </div>
        );
      })}
      <div>{label('reuseHint')}</div>
      <div className="participant-field-hint">{label('reuseProtection')}</div>
    </>
  );
}
