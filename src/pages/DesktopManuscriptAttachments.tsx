import { SaveOutcomeToast } from '../components/desktop/SaveOutcomeToast';
import { useEffect, useRef, useState } from 'react';
import type { AssetCatalogItem } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, useLocale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';
import { assetListSummary } from './desktopAssetDisplay';
import { DesktopAssetPreview, assetDialogClasses } from './DesktopAssetPreview';
import { DesktopManuscriptAttachmentPicker } from './DesktopManuscriptAttachmentPicker';
import { useDesktopManuscriptAttachmentsController } from './useDesktopManuscriptAttachmentsController';
import '../styles/pages/desktop-media-picker.css';

export function DesktopManuscriptAttachments(props: {
  host: DesktopReadHost;
  sessionId: string;
  manuscriptId: string;
  focusAssetId?: string;
  onClose: () => void;
}) {
  const locale = useLocale();
  const model = useDesktopManuscriptAttachmentsController(
    props.host,
    props.sessionId,
    props.manuscriptId,
    props.onClose,
  );
  const [preview, setPreview] = useState<AssetCatalogItem | null>(null);
  const focused = useRef(false);
  const entries = model.attachments.data?.entries ?? [];
  const [limit, setLimit] = useState(100);
  const title = model.attachments.data
    ? dashboardTitle(model.attachments.data.manuscript.title, locale)
    : '';
  const disabled = model.busy || model.unknown;
  useEffect(() => {
    if (!props.focusAssetId || focused.current || !model.attachments.data) return;
    const row = document.getElementById(`manuscript-attachment-${props.focusAssetId}`);
    if (row) {
      row.scrollIntoView({ block: 'nearest' });
      row.focus();
      focused.current = true;
    }
  }, [props.focusAssetId, model.attachments.data]);
  const feedback = (
    <>
      {model.failed && <p role="alert">{t(locale, 'app.assets.saveFailed')}</p>}
      {model.unknown && <SaveOutcomeToast />}
    </>
  );
  const confirm = (
    <PanelButton
      variant="primary"
      disabled={model.busy || (!model.unknown && !model.selected)}
      onClick={() => void (model.unknown ? model.check() : model.save())}
    >
      {t(
        locale,
        model.unknown
          ? 'app.metadata.check'
          : model.mode === 'remove'
            ? 'app.attachments.removeAction'
            : 'app.attachments.addAction',
      )}
    </PanelButton>
  );
  return (
    <>
      <ModalPanel
        hideCloseButton
        {...assetDialogClasses}
        className={`desktop-creation-dialog desktop-media-picker desktop-manuscript-attachments ${model.mode === 'remove' ? 'desktop-attachment-removal' : ''}`}
        isOpen={model.mode !== 'add' && !preview}
        onClose={model.close}
        closeDisabled={disabled}
        closeLabel={t(locale, 'app.dashboard.close')}
        title={t(
          locale,
          model.mode === 'remove' ? 'app.attachments.removeTitle' : 'app.attachments.title',
        )}
        footer={
          model.mode === 'remove' ? (
            <>
              <PanelButton variant="ghost" disabled={disabled} onClick={model.close}>
                {t(locale, 'app.dashboard.cancel')}
              </PanelButton>
              {confirm}
            </>
          ) : (
            <>
              <PanelButton variant="ghost" disabled={disabled} onClick={model.close}>
                {t(locale, 'app.dashboard.close')}
              </PanelButton>
              <PanelButton
                variant="primary"
                disabled={disabled || !model.attachments.data}
                onClick={model.add}
              >
                {t(locale, 'app.attachments.add')}
              </PanelButton>
            </>
          )
        }
      >
        {model.mode === 'remove' ? (
          <>
            <strong>{model.selected?.asset.display_name}</strong>
            <p>{tf(locale, 'app.attachments.removeHint', { title })}</p>
            <p className="creation-hint">{t(locale, 'app.attachments.undoHint')}</p>
          </>
        ) : (
          <>
            <strong>{title}</strong>
            <p className="creation-hint">{t(locale, 'app.attachments.hint')}</p>
            {model.attachments.isFetching && (
              <p role="status">{t(locale, 'app.workspace.loading')}</p>
            )}
            {model.attachments.isError && (
              <>
                <p role="alert">{t(locale, 'app.workspace.loadFailed')}</p>
                <PanelButton
                  variant="subtle"
                  icon="RotateCcw"
                  onClick={() => void model.attachments.refetch()}
                >
                  {t(locale, 'app.dashboard.retry')}
                </PanelButton>
              </>
            )}
            <ul className="desktop-attachment-list">
              {entries
                .slice(
                  0,
                  Math.max(
                    limit,
                    entries.findIndex((e) => e.item.asset.id === props.focusAssetId) + 1,
                  ),
                )
                .map(({ item, link }, index) => (
                  <li
                    key={link.id}
                    id={`manuscript-attachment-${item.asset.id}`}
                    tabIndex={-1}
                    data-asset-id={item.asset.id}
                  >
                    <div>
                      <strong>{item.asset.display_name}</strong>
                      <p className="creation-hint">
                        {assetListSummary(item.content, locale)} ·{' '}
                        {tf(locale, 'app.attachments.joined', {
                          date: new Intl.DateTimeFormat(locale, {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          }).format(new Date(link.created_at)),
                        })}
                        {item.content.status !== 'present' &&
                          ` · ${t(locale, `app.assets.status.${item.content.status}`)}`}
                      </p>
                    </div>
                    <PanelButton
                      variant="subtle"
                      size="compact"
                      aria-label={
                        entries.length > 1
                          ? `${t(locale, 'app.assets.preview')} · ${t(locale, 'app.attachments.title')} ${index + 1}`
                          : undefined
                      }
                      onClick={() => setPreview(item)}
                    >
                      {t(locale, 'app.assets.preview')}
                    </PanelButton>
                    <PanelButton
                      variant="subtle"
                      size="compact"
                      aria-label={
                        entries.length > 1
                          ? `${t(locale, 'app.attachments.remove')} · ${t(locale, 'app.attachments.title')} ${index + 1}`
                          : undefined
                      }
                      onClick={() => model.remove(item, link)}
                    >
                      {t(locale, 'app.attachments.remove')}
                    </PanelButton>
                  </li>
                ))}
            </ul>
            {entries.length > limit && (
              <PanelButton variant="subtle" onClick={() => setLimit(limit + 100)}>
                {t(locale, 'app.assets.showMore')}
              </PanelButton>
            )}
            {model.attachments.data && !entries.length && (
              <p>{t(locale, 'app.attachments.empty')}</p>
            )}
            <p className="creation-hint">{t(locale, 'app.attachments.kept')}</p>
          </>
        )}
        {feedback}
      </ModalPanel>
      {model.mode === 'add' && (
        <DesktopManuscriptAttachmentPicker
          {...props}
          selected={model.selected}
          disabled={disabled}
          previewing={preview !== null}
          title={title}
          onClose={model.close}
          footer={
            <>
              <PanelButton variant="ghost" disabled={disabled} onClick={model.close}>
                {t(locale, 'app.dashboard.cancel')}
              </PanelButton>
              {confirm}
            </>
          }
          feedback={feedback}
          attachedIds={entries.map((e) => e.item.asset.id)}
          onSelect={model.select}
          onPreview={setPreview}
          onImported={model.imported}
        />
      )}
      {preview && (
        <DesktopAssetPreview
          host={props.host}
          sessionId={props.sessionId}
          item={preview}
          onClose={() => setPreview(null)}
          onInfo={() => setPreview(null)}
        />
      )}
    </>
  );
}
