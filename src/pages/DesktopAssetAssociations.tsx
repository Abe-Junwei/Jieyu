import type { AssetUseView } from '../app/desktopProjectReadPageAccess';
import { DesktopAssetSensitivity } from './DesktopAssetSensitivity';
import { useRef, useState } from 'react';
import '../styles/pages/desktop-media-picker.css';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelFeedback } from '../components/ui/PanelFeedback';
import { PanelButton } from '../components/ui/PanelButton';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, tf, useLocale } from '../i18n';
import { assetDialogClasses } from './DesktopAssetPreview';
import { DesktopAssetAssociationEditor } from './DesktopAssetAssociationEditor';
import { assetTargetLabel, groupAssetUses } from './desktopAssetAssociationDisplay';
import type { AssociationSource } from './desktopAssetAssociationDraft';
import { useDesktopAssetUsesController } from './useDesktopAssetUsesController';
export function DesktopAssetAssociations({
  host,
  sessionId,
  assetId,
  initialCreate,
  initialManage = false,
  readOnly = false,
  onClose,
}: {
  host: DesktopReadHost;
  sessionId: string;
  assetId: string;
  initialCreate: boolean;
  initialManage?: boolean;
  readOnly?: boolean;
  onClose: () => void;
}) {
  const locale = useLocale();
  const closeButton = useRef<HTMLButtonElement>(null);
  const [limit, setLimit] = useState(100);
  const model = useDesktopAssetUsesController(host, sessionId, assetId, onClose);
  const [managing, setManaging] = useState(initialCreate || initialManage);
  const [editor, setEditor] = useState<AssociationSource | null>(
    initialCreate ? { kind: 'create' } : null,
  );
  const data = model.uses.isFetching || model.uses.isError ? undefined : model.uses.data;
  const groups = groupAssetUses(data?.entries ?? [], limit);
  const openAction = (entry: AssetUseView) =>
    t(
      locale,
      entry.location?.target.kind === 'manuscript'
        ? entry.origin === 'link'
          ? 'app.attachments.view'
          : 'app.attachments.openManuscript'
        : 'app.dashboard.open',
    );
  const groupLabels = {
    recording: 'app.assets.origin.recording',
    attachment: 'app.attachments.role',
    segment: 'app.assets.group.segment',
    source: 'app.assets.origin.source',
    lexicon: 'app.assets.group.lexicon',
  } as const;
  return (
    <>
      <ModalPanel
        hideCloseButton
        {...assetDialogClasses}
        {...(readOnly
          ? {
              className:
                'desktop-creation-dialog desktop-media-picker desktop-manuscript-attachments',
            }
          : {})}
        isOpen={editor === null}
        onClose={onClose}
        closeLabel={t(locale, 'app.dashboard.close')}
        title={t(locale, 'app.assets.uses')}
        footer={
          <>
            <PanelButton ref={closeButton} onClick={onClose}>
              {t(locale, 'app.dashboard.close')}
            </PanelButton>
            {!readOnly && (
              <PanelButton
                variant="primary"
                disabled={!data}
                onClick={() => (managing ? setEditor({ kind: 'create' }) : setManaging(true))}
              >
                {t(locale, managing ? 'app.assets.associate' : 'app.assets.manageAssociations')}
              </PanelButton>
            )}
          </>
        }
      >
        {model.uses.isFetching && <p role="status">{t(locale, 'app.assets.loadingUses')}</p>}
        {model.uses.isError && (
          <>
            <PanelFeedback level="error" role="alert">
              {t(locale, 'app.assets.usesFailed')}
            </PanelFeedback>
            <div className="desktop-asset-pagination">
              <PanelButton
                variant="subtle"
                icon="RotateCcw"
                onClick={() => {
                  closeButton.current?.focus();
                  void model.uses.refetch();
                }}
              >
                {t(locale, 'app.dashboard.retry')}
              </PanelButton>
            </div>
          </>
        )}
        {data && (
          <>
            <p className="dashboard-info-note" data-testid="asset-use-total">
              {tf(locale, 'app.assets.usageTotal', { count: data.total })}
            </p>
            {data.total === 0 && !data.sensitivity?.linkedElsewhere && (
              <p>{t(locale, 'app.assets.noUses')}</p>
            )}
            {groups.map(({ key, total, entries }) => (
              <section key={key} className="desktop-asset-use-group">
                <h3 className="dashboard-info-note">
                  {t(locale, groupLabels[key])} · {total}
                </h3>
                {entries.length > 0 && (
                  <ul className="desktop-asset-use-list">
                    {entries.map((entry, index) => (
                      <li key={`${entry.origin}/${entry.id}`}>
                        <div className="desktop-asset-use-heading">
                          {!readOnly && entry.location?.available ? (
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
                              {entry.location &&
                                !entry.location.available &&
                                ` · ${t(locale, 'app.assets.targetUnavailable')}`}
                            </p>
                          )}
                        </div>
                        {(entry.origin === 'unitAudio' || entry.origin === 'unitText') && (
                          <p className="dashboard-info-note">
                            {t(locale, `app.assets.origin.${entry.origin}`)}
                          </p>
                        )}
                        {entry.origin === 'recording' &&
                          entry.sourceLabel === 'pending-original' && (
                            <p className="dashboard-info-note">
                              {t(locale, 'app.assets.pendingOriginal')}
                            </p>
                          )}
                        {entry.origin === 'recording' && entry.sourceLabel === 'pending-target' && (
                          <p className="dashboard-info-note">
                            {t(locale, 'app.assets.pendingTarget')}
                          </p>
                        )}
                        {readOnly && entry.location?.available && (
                          <PanelButton
                            variant="subtle"
                            size="compact"
                            aria-label={
                              groups.length > 1 || entries.length > 1
                                ? `${openAction(entry)} · ${t(locale, groupLabels[key])} ${index + 1}`
                                : undefined
                            }
                            onClick={() => void model.open(entry)}
                          >
                            {openAction(entry)}
                          </PanelButton>
                        )}
                        {!readOnly && managing && entry.link?.purpose_note && (
                          <p>{entry.link.purpose_note}</p>
                        )}
                        {!readOnly && managing && entry.link?.additional_restriction && (
                          <p>
                            {t(locale, 'app.assets.additionalRestriction')} ·{' '}
                            {entry.link.additional_restriction}
                          </p>
                        )}
                        {!readOnly && managing && entry.link && (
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
                )}
              </section>
            ))}
            <DesktopAssetSensitivity mode="uses" value={data.sensitivity} />
            {data.entries.length > limit && (
              <PanelButton variant="subtle" onClick={() => setLimit(limit + 100)}>
                {t(locale, 'app.assets.showMore')}
              </PanelButton>
            )}
            {data.protection.otherAssets > 0 && (
              <p className="dashboard-info-note">
                {tf(locale, 'app.assets.sharedProtection', { count: data.protection.otherAssets })}
              </p>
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
