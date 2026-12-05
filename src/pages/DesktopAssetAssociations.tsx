import { useState } from 'react';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, tf, useLocale } from '../i18n';
import { assetDialogClasses } from './DesktopAssetPreview';
import { DesktopAssetAssociationEditor } from './DesktopAssetAssociationEditor';
import { assetTargetLabel } from './desktopAssetAssociationDisplay';
import type { AssociationSource } from './desktopAssetAssociationDraft';
import { useDesktopAssetUsesController } from './useDesktopAssetUsesController';
export function DesktopAssetAssociations({
  host,
  sessionId,
  assetId,
  initialCreate,
  initialManage = false,
  onClose,
}: {
  host: DesktopReadHost;
  sessionId: string;
  assetId: string;
  initialCreate: boolean;
  initialManage?: boolean;
  onClose: () => void;
}) {
  const locale = useLocale();
  const [limit, setLimit] = useState(100);
  const model = useDesktopAssetUsesController(host, sessionId, assetId, onClose);
  const [managing, setManaging] = useState(initialCreate || initialManage);
  const [editor, setEditor] = useState<AssociationSource | null>(
    initialCreate ? { kind: 'create' } : null,
  );
  const data = model.uses.data;
  const direct = data?.entries.filter((entry) => entry.origin === 'link') ?? [];
  return (
    <>
      <ModalPanel
        {...assetDialogClasses}
        isOpen={editor === null}
        onClose={onClose}
        closeLabel={t(locale, 'app.dashboard.close')}
        title={t(locale, 'app.assets.uses')}
        footer={
          <>
            <PanelButton onClick={onClose}>{t(locale, 'app.dashboard.close')}</PanelButton>
            <PanelButton
              variant="primary"
              disabled={!data}
              onClick={() => (managing ? setEditor({ kind: 'create' }) : setManaging(true))}
            >
              {t(locale, managing ? 'app.assets.associate' : 'app.assets.manageAssociations')}
            </PanelButton>
          </>
        }
      >
        {model.uses.isFetching && <p role="status">{t(locale, 'app.workspace.loading')}</p>}
        {model.uses.isError && (
          <>
            <p role="alert">{t(locale, 'app.workspace.loadFailed')}</p>
            <PanelButton onClick={() => void model.uses.refetch()}>
              {t(locale, 'app.dashboard.retry')}
            </PanelButton>
          </>
        )}
        {data && (
          <>
            <p>
              {data.snapshot.asset.display_name} ·{' '}
              {tf(locale, 'app.assets.associationCount', { count: direct.length })}
            </p>
            {data.entries.length === 0 && <p>{t(locale, 'app.assets.noUses')}</p>}
            <ul className="desktop-asset-use-list">
              {data.entries.slice(0, limit).map((entry) => (
                <li key={`${entry.origin}/${entry.id}`}>
                  <div className="desktop-asset-use-heading">
                    <p className="dashboard-info-note">
                      {t(
                        locale,
                        entry.origin === 'link' && entry.location
                          ? `app.assets.target.${entry.location.target.kind}`
                          : `app.assets.origin.${entry.origin}`,
                      )}
                    </p>
                    {entry.location?.available ? (
                      <button
                        className="dashboard-item-title"
                        onClick={() => void model.open(entry)}
                      >
                        {assetTargetLabel(entry.location, locale)}
                      </button>
                    ) : (
                      <p>
                        {entry.location
                          ? assetTargetLabel(entry.location, locale)
                          : entry.sourceLabel}
                        {entry.location && ` · ${t(locale, 'app.assets.targetUnavailable')}`}
                      </p>
                    )}
                  </div>
                  {managing && entry.link?.purpose_note && <p>{entry.link.purpose_note}</p>}
                  {managing && entry.link?.additional_restriction && (
                    <p>
                      {t(locale, 'app.assets.additionalRestriction')} ·{' '}
                      {entry.link.additional_restriction}
                    </p>
                  )}
                  {managing && entry.link && (
                    <div className="desktop-asset-pagination">
                      <PanelButton
                        disabled={!entry.location?.available}
                        onClick={() => setEditor({ kind: 'edit', linkId: entry.link!.id })}
                      >
                        {t(locale, 'app.assets.editAssociation')}
                      </PanelButton>
                      <PanelButton
                        onClick={() => setEditor({ kind: 'unlink', linkId: entry.link!.id })}
                      >
                        {t(locale, 'app.assets.unlink')}
                      </PanelButton>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {data.entries.length > limit && (
              <PanelButton onClick={() => setLimit(limit + 100)}>
                {t(locale, 'app.assets.showMore')}
              </PanelButton>
            )}
            {data.protection.otherAssets > 0 && (
              <p className="dashboard-info-note">
                {tf(locale, 'app.assets.sharedProtection', { count: data.protection.otherAssets })}
              </p>
            )}
            {data.protection.held && (
              <p className="dashboard-info-note">{t(locale, 'app.assets.heldProtection')}</p>
            )}
          </>
        )}
        {model.locateFailed && <p role="alert">{t(locale, 'app.assets.locateFailed')}</p>}
      </ModalPanel>
      {editor && (
        <DesktopAssetAssociationEditor
          key={`${editor.kind}/${editor.kind === 'create' ? '' : editor.linkId}`}
          {...{ host, sessionId, assetId }}
          source={editor}
          onClose={() => setEditor(null)}
        />
      )}
    </>
  );
}
