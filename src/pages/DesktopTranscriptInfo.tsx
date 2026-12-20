import { useEffect, useState, type ComponentProps } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import { createDesktopClient, type AssetCatalogItem } from '../app/desktopProjectReadPageAccess';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import { useToast } from '../contexts/ToastContext';
import { useLocale, t } from '../i18n';
import { DesktopMetadataDialog } from './DesktopMetadataDialog';
import { DesktopAssetForm } from './DesktopAssetForm';
import { ModalPanel } from '../components/ui/ModalPanel';

export function DesktopTranscriptInfo(props: ComponentProps<typeof DesktopMetadataDialog>) {
  const { host, sessionId, id } = props;
  const [target, setTarget] = useState<string | null>(null);
  const [item, setItem] = useState<AssetCatalogItem | null>(null);
  const [returning, setReturning] = useState(false);
  const locale = useLocale();
  const { showToast } = useToast();
  function back() {
    setTarget(null);
    setItem(null);
    setReturning(true);
  }
  useEffect(() => {
    if (!target) return;
    let active = true;
    const current = () => active && readOpenProjectSession() === sessionId;
    const client = createDesktopClient({ desktopCall: host.desktopCall });
    async function open() {
      try {
        const catalog = await client.readAssetCatalog(sessionId, { assetId: target! });
        if (!current()) return;
        const latest = await client.getManuscriptMetadata(sessionId, id);
        if (!current()) return;
        const selected = catalog.find((entry) => entry.asset.id === target);
        if (latest.source?.assetId !== target || !selected) {
          showToast(t(locale, 'app.metadata.changedSource'), 'warning');
          back();
        } else setItem(selected);
      } catch {
        if (current()) {
          showToast(t(locale, 'app.workspace.loadFailed'), 'error');
          back();
        }
      }
    }
    void open();
    return () => {
      active = false;
    };
  }, [host, id, locale, sessionId, showToast, target]);
  if (!featureFlags.desktopFieldworkPanelsEnabled || !featureFlags.desktopProjectAssetsV1Enabled)
    return <DesktopMetadataDialog {...props} />;
  if (!target)
    return <DesktopMetadataDialog {...props} onSource={setTarget} returnToSource={returning} />;
  if (!item)
    return (
      <ModalPanel
        isOpen
        title={t(locale, 'app.metadata.source')}
        onClose={back}
        closeLabel={t(locale, 'app.dashboard.close')}
      >
        <p role="status">{t(locale, 'app.workspace.loading')}</p>
      </ModalPanel>
    );
  return (
    <DesktopAssetForm
      host={host}
      sessionId={sessionId}
      item={item}
      returningToTranscript
      source={{ kind: 'edit', assetId: target }}
      onClose={back}
    />
  );
}
