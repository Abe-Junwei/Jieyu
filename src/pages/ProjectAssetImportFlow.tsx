import { useRef, useState } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import type { AssetCandidateView } from '../app/desktopProjectReadPageAccess';
import { useToast } from '../contexts/ToastContext';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, useLocale } from '../i18n';
import { DesktopAssetForm } from './DesktopAssetForm';
import { ImportOutcomePanel } from './ImportOutcomePanel';

export function ProjectAssetImportFlow({
  host,
  sessionId,
  candidate,
  close,
  choose,
  locate,
  setBlocked,
}: {
  host: DesktopReadHost;
  sessionId: string;
  candidate: AssetCandidateView | null;
  close: (returnFocus?: boolean) => void;
  choose: () => Promise<boolean>;
  locate: (id: string) => void;
  setBlocked: (value: boolean) => void;
}) {
  const locale = useLocale();
  const { showToast } = useToast();
  const next = useRef('');
  const [operation, setOperation] = useState('');
  if (!candidate)
    return featureFlags.desktopAssetNamingEnabled ? (
      <ImportOutcomePanel {...{ host, sessionId, operation, locate, setBlocked }} />
    ) : null;
  const source = { kind: 'import' as const, candidate };
  if (!featureFlags.desktopAssetNamingEnabled)
    return (
      <DesktopAssetForm
        key={candidate.candidateId}
        {...{ host, sessionId, source }}
        onClose={close}
      />
    );
  return (
    <DesktopAssetForm
      key={candidate.candidateId}
      {...{ host, sessionId }}
      source={{
        ...source,
        namingSession: next.current,
        onUnconfirmed: (id) => {
          next.current = '';
          setOperation(id);
          setBlocked(true);
          close();
        },
      }}
      onSaved={(snapshot, id, reused, continueImport, refreshed) => {
        if (!refreshed) showToast(t(locale, 'app.workspace.refreshAfterWrite'), 'warning', 0);
        else
          showToast(
            t(locale, reused ? 'app.naming.reused' : 'app.naming.saved'),
            'success',
            undefined,
            'asset-import-result',
          );
        close(false);
        if (continueImport && !reused) {
          next.current = id ?? '';
          void choose().then((ok) => {
            if (!ok) next.current = '';
          });
        } else {
          next.current = '';
          locate(snapshot.asset.id);
        }
      }}
      onClose={() => {
        next.current = '';
        close();
      }}
    />
  );
}
