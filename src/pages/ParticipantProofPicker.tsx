import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { AssetCandidateView, ParticipantEvidence } from '../app/desktopProjectReadPageAccess';
import { DesktopTabs } from '../components/ui/DesktopTabs';
import { FormField } from '../components/ui/FormField';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { t, useLocale } from '../i18n';
import { DraftText } from './ParticipantFieldsControls';
import { fieldLabel, type FieldLabel } from './ParticipantFieldsModel';
import {
  discardProof,
  initialChoice,
  proofCandidate,
  proofChoice,
  type Choice,
  type Original,
  type ProofContext,
} from './ParticipantProofChoice';
import { ProofDuplicates, ProofOptions } from './ParticipantProofOptions';
import { useDesktopAssetImportPicker } from './useDesktopAssetImportPicker';

type Source = 'project' | 'local';

export function ParticipantProofPicker({
  host,
  sessionId,
  assets,
  linked,
  current,
  previous,
  expired,
  onClose,
  onApply,
}: ProofContext & {
  assets: Original[];
  linked: ParticipantEvidence[];
  current: ParticipantEvidence | undefined;
  previous: AssetCandidateView | undefined;
  expired: boolean;
  onApply: (entry: ParticipantEvidence, file?: AssetCandidateView) => void;
  onClose: () => void;
}) {
  const locale = useLocale();
  const label = (key: FieldLabel) => fieldLabel(locale, key);
  const prefix = useId();
  const [source, setSource] = useState<Source>(current?.local ? 'local' : 'project');
  const [choice, setChoice] = useState(() => initialChoice(previous, current));
  const update = (patch: Partial<Choice>) => setChoice((prior) => ({ ...prior, ...patch }));
  const pending = useRef<string | null>(null);
  const { desktopCall } = host;
  const firstTab = current?.local ? 'local' : 'project';
  useLayoutEffect(() => {
    document.getElementById(prefix + '-' + firstTab + '-tab')?.focus();
  }, [prefix, firstTab]);
  const picker = useDesktopAssetImportPicker(host, sessionId, undefined, (candidate) => {
    const file = proofCandidate(candidate, assets, linked);
    if (pending.current) discardProof(desktopCall, sessionId, pending.current);
    pending.current = file.candidateId;
    const prior = choice.file ? choice : initialChoice(previous, current);
    const next = initialChoice(file);
    // Only carry the user's metadata across verification of the very same content.
    // The range and sensitivity decision always start over on a new choice.
    if (!file.duplicates.length && file.sha256 === prior.file?.sha256) {
      if (prior.displayName !== prior.file.filename) next.displayName = prior.displayName;
      next.source = prior.source;
    }
    setChoice(next);
  });
  useLayoutEffect(() => {
    return () => {
      if (pending.current) discardProof(desktopCall, sessionId, pending.current);
      pending.current = null;
    };
  }, [desktopCall, sessionId]);
  function clear() {
    if (pending.current) discardProof(desktopCall, sessionId, pending.current);
    pending.current = null;
    setChoice(initialChoice());
  }
  function switchTo(next: Source) {
    if (next === source) return;
    picker.cancelChoose();
    clear();
    setSource(next);
    document.getElementById(prefix + '-' + next + '-tab')?.focus();
  }
  function choose() {
    void picker.choose();
  }
  const { file, reused } = choice;
  const { entry, duration, asset, invalid, confirm, fresh, unavailable } = proofChoice(
    choice,
    assets,
    current,
  );
  const project = source === 'project';
  const stale = !project && expired && !!file && file === previous;
  const blocked =
    file &&
    linked.some((other) =>
      other.local?.kind === 'new'
        ? other.sha256 === file.sha256
        : file.duplicates.length === 1 && file.duplicates[0]?.id === other.assetId,
    );
  const issue = stale
    ? 'fileStale'
    : unavailable
      ? 'unavailableOriginal'
      : blocked
        ? 'linked'
        : null;
  const duplicates = !picker.choosing && !!file && !fresh && !reused && !issue;
  const ready = project ? !!asset : !picker.choosing && !!file && !issue && !duplicates;
  const multiple = file && file.duplicates.length > 1;
  const available = assets.filter((item) => !linked.some((other) => other.assetId === item.id));
  const reselect = (
    <PanelButton variant="subtle" onClick={choose}>
      {label('reselect')}
    </PanelButton>
  );
  const tabs = [
    { id: 'project' as const, label: label('projectAssets') },
    { id: 'local' as const, label: label('localFile') },
  ];
  return (
    <ModalPanel
      isOpen
      hideCloseButton
      onClose={onClose}
      title={label('linkTitle')}
      closeLabel={t(locale, 'app.dashboard.close')}
      className="desktop-creation-dialog participant-proof-picker"
      titleClassName="creation-dialog-title"
      headerClassName="creation-dialog-header"
      bodyClassName="creation-dialog-body"
      footerClassName="creation-dialog-footer"
      footer={
        <>
          <PanelButton onClick={onClose}>{t(locale, 'app.dashboard.cancel')}</PanelButton>
          {duplicates && (
            <PanelButton
              variant="primary"
              disabled={
                !asset ||
                asset.sha256 !== file.sha256 ||
                linked.some((other) => other.assetId === choice.id)
              }
              onClick={() => update({ reused: true, confirmed: false, start: '', end: '' })}
            >
              {label('reuse')}
            </PanelButton>
          )}
          {ready && (
            <PanelButton
              variant="primary"
              disabled={!entry}
              onClick={() => {
                if (!entry) return;
                onApply(entry, file);
                pending.current = null;
              }}
            >
              {label('apply')}
            </PanelButton>
          )}
        </>
      }
    >
      <DesktopTabs
        prefix={prefix}
        label={label('linkTitle')}
        items={tabs}
        appearance="underline"
        value={source}
        onChange={switchTo}
      />
      <div role="tabpanel" hidden id={prefix + (project ? '-local' : '-project')} />
      <div
        className="participant-proof-options"
        role="tabpanel"
        id={prefix + '-' + source}
        aria-labelledby={prefix + '-' + source + '-tab'}
      >
        {file && picker.chooseFailed && (
          <div className="dialog-field-error" role="alert">
            {label('fileFailed')}
          </div>
        )}
        {project ? (
          available.length ? (
            <FormField label={label('original')}>
              <select
                value={choice.id}
                onChange={(e) => setChoice({ ...initialChoice(), id: e.target.value })}
              >
                <option value="">—</option>
                {available.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </FormField>
          ) : (
            <>
              <div>{label(assets.length ? 'allLinked' : 'noAsset')}</div>
              <PanelButton variant="subtle" onClick={() => switchTo('local')}>
                {label('addLocal')}
              </PanelButton>
            </>
          )
        ) : picker.choosing ? (
          <div role="status">{label('checkFile')}</div>
        ) : !file ? (
          picker.chooseFailed ? (
            <>
              <div className="dialog-field-error" role="alert">
                {label('fileFailed')}
              </div>
              <div className="participant-proof-header">
                <PanelButton variant="subtle" onClick={choose}>
                  {t(locale, 'app.dashboard.retry')}
                </PanelButton>
                {reselect}
              </div>
            </>
          ) : (
            <>
              <div>{label('copyHint')}</div>
              <PanelButton variant="subtle" disabled={!host.chooseProjectAsset} onClick={choose}>
                {label('chooseFile')}
              </PanelButton>
            </>
          )
        ) : issue ? (
          <>
            <strong>{file.filename}</strong>
            <div role="alert" className={stale || unavailable ? 'dialog-field-error' : undefined}>
              {label(issue)}
            </div>
            {reselect}
          </>
        ) : fresh ? (
          <>
            <div className="participant-proof-header">
              <strong>{file.filename}</strong>
              {reselect}
            </div>
            <DraftText
              label={label('fileName')}
              value={choice.displayName}
              onChange={(value) => update({ displayName: value ?? '' })}
              error={choice.displayName.trim() ? undefined : 'nameRequired'}
            />
            <DraftText
              label={label('fileSource')}
              value={choice.source}
              onChange={(source) => update({ source })}
            />
            <div className="participant-field-hint">{label('copyHint')}</div>
          </>
        ) : (
          <>
            {!multiple && (
              <div>
                {label('selectedFile')} · {file.filename}
              </div>
            )}
            {reused ? (
              <strong>
                {label('reusing')} · {asset?.label}
              </strong>
            ) : (
              <ProofDuplicates
                file={file}
                assets={assets}
                linked={linked}
                choice={choice}
                update={update}
              />
            )}
            {reselect}
          </>
        )}
        {ready && (
          <ProofOptions
            choice={choice}
            update={update}
            duration={duration}
            invalid={invalid}
            confirm={confirm}
          />
        )}
      </div>
    </ModalPanel>
  );
}
