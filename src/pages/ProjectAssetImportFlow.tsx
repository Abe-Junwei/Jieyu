import { NamingFileLine } from './NamingFileLine';
import { ImportOutcomePanel } from './ImportOutcomePanel';
import { useRef, useState } from 'react';
import type {
  AssetSnapshot,
  AssetCandidateView,
  AssetCatalogItem,
} from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { t, useLocale } from '../i18n';
import { DesktopAssetForm } from './DesktopAssetForm';
import { assetDialogClasses } from './DesktopAssetPreview';
import { transcriptionAssetAvailable } from './desktopAssetDisplay';
import { featureFlags } from '../ai/config/featureFlags';

export function ProjectAssetImportFlow({
  host,
  sessionId,
  candidate,
  close,
  choose,
  catalog,
  onCreate,
}: {
  host: DesktopReadHost;
  sessionId: string;
  candidate: AssetCandidateView | null;
  close: () => void;
  choose: () => Promise<boolean>;
  catalog: AssetCatalogItem[] | undefined;
  onCreate: (item: AssetCatalogItem) => void;
}) {
  const locale = useLocale();
  const next = useRef('');
  const [done, setDone] = useState<{ snapshot: AssetSnapshot; reused: boolean }>();
  const committed = useRef(false);
  const [operation, setOperation] = useState('');
  if (!candidate)
    return featureFlags.desktopAssetNamingEnabled ? (
      <ImportOutcomePanel {...{ host, sessionId, operation }} />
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
  if (!done)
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
            close();
          },
        }}
        onSaved={(snapshot, id, reused) => {
          committed.current = true;
          if (!reused) next.current = id ?? '';
          setDone({ snapshot, reused: !!reused });
        }}
        onClose={() => {
          if (!committed.current) {
            next.current = '';
            close();
          }
        }}
      />
    );
  const item = catalog?.find((row) => row.asset.id === done.snapshot.asset.id);
  const finish = () => {
    next.current = '';
    committed.current = false;
    setDone(undefined);
    close();
  };
  return (
    <ModalPanel
      isOpen
      hideCloseButton
      {...assetDialogClasses}
      className={assetDialogClasses.className + ' naming-dialog'}
      title={t(locale, done.reused ? 'app.naming.reused' : 'app.naming.saved')}
      closeLabel={t(locale, 'app.dashboard.close')}
      onClose={finish}
      footer={
        <div className="metadata-actions">
          <PanelButton variant="ghost" onClick={finish}>
            {t(locale, 'app.naming.view')}
          </PanelButton>
          <PanelButton
            variant="primary"
            onClick={() => {
              committed.current = false;
              setDone(undefined);
              close();
              void choose().then((ok) => {
                if (!ok) next.current = '';
              });
            }}
          >
            {t(locale, 'app.naming.next')}
          </PanelButton>
        </div>
      }
    >
      <NamingFileLine filename={done.snapshot.asset.display_name} mimeType={candidate.mimeType} />
      {done.reused && <p>{t(locale, 'app.naming.continued')}</p>}
      {item && transcriptionAssetAvailable(item) && (
        <PanelButton
          variant="subtle"
          onClick={() => {
            finish();
            onCreate(item);
          }}
        >
          {t(locale, 'app.naming.create')}
        </PanelButton>
      )}
    </ModalPanel>
  );
}
