import { QingEmpty } from '../components/QingEmpty';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import type { AssetCatalogItem } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, useLocale } from '../i18n';
import { assetDuration, assetMetadata, transcriptionAssetAvailable } from './desktopAssetDisplay';
import { useDesktopAssetPreviewController } from './useDesktopAssetPreviewController';
import '../styles/pages/desktop-project-creation.css';

export const assetDialogClasses = {
  className: 'desktop-creation-dialog desktop-asset-dialog',
  titleClassName: 'creation-dialog-title',
  headerClassName: 'creation-dialog-header',
  bodyClassName: 'creation-dialog-body',
  footerClassName: 'creation-dialog-footer',
};
export function DesktopAssetPreview({
  host,
  sessionId,
  item,
  onClose,
  onInfo,
  onReconnect,
  onCreate,
}: {
  host: DesktopReadHost;
  sessionId: string;
  item: AssetCatalogItem;
  onClose: () => void;
  onInfo: () => void;
  onReconnect?: () => void;
  onCreate?: () => void;
}) {
  const locale = useLocale();
  const model = useDesktopAssetPreviewController(host, sessionId, item.asset.id);
  const content = model.preview;
  const metadata =
    content?.previewKind === 'audio' || content?.previewKind === 'video'
      ? { ...content, durationSec: null }
      : (content ?? item.content);
  return (
    <ModalPanel
      hideCloseButton
      {...assetDialogClasses}
      isOpen
      onClose={onClose}
      closeLabel={t(locale, 'app.dashboard.close')}
      title={t(
        locale,
        content?.previewKind === 'image'
          ? 'app.assets.imagePreview'
          : content?.previewKind === 'audio'
            ? 'app.assets.audioPreview'
            : content?.previewKind === 'video'
              ? 'app.assets.videoPreview'
              : 'app.assets.preview',
      )}
      footer={
        <>
          <PanelButton onClick={onClose}>{t(locale, 'app.dashboard.close')}</PanelButton>
          {onCreate && transcriptionAssetAvailable(item) && (
            <PanelButton onClick={onCreate}>{t(locale, 'app.assets.createManuscript')}</PanelButton>
          )}
          {onReconnect && (content?.status === 'missing' || content?.status === 'corrupt') && (
            <PanelButton onClick={onReconnect}>{t(locale, 'app.assets.reconnect')}</PanelButton>
          )}
          <PanelButton variant="primary" onClick={onInfo}>
            {t(locale, 'app.assets.info')}
          </PanelButton>
        </>
      }
    >
      <p className="dashboard-info-name">
        {item.asset.display_name} · {assetMetadata(metadata, locale)}
        {model.measured && ` · ${model.measured}`}
      </p>
      {!content && !model.failed && <p role="status">{t(locale, 'app.assets.checking')}</p>}
      {model.failed && (
        <>
          <p role="alert">{t(locale, 'app.assets.previewFailed')}</p>
          <PanelButton variant="subtle" icon="RotateCcw" onClick={model.retry}>
            {t(locale, 'app.dashboard.retry')}
          </PanelButton>
        </>
      )}
      {content?.status === 'missing' && !model.failed && <QingEmpty scene="missing" />}
      {content && content.status !== 'ready' && (
        <p role="alert">{t(locale, `app.assets.${content.status}`)}</p>
      )}
      {content?.status === 'ready' && !content.url && <p>{t(locale, 'app.assets.unsupported')}</p>}
      {content?.url && content.previewKind === 'image' && (
        <img
          className="desktop-asset-image"
          src={content.url}
          alt={item.asset.display_name}
          onLoad={(event) =>
            model.setMeasured(
              `${event.currentTarget.naturalWidth} × ${event.currentTarget.naturalHeight}`,
            )
          }
          onError={() => model.setMeasured(t(locale, 'app.assets.decodeFailed'))}
        />
      )}
      {content?.url && content.previewKind === 'video' && (
        <video
          className="desktop-asset-video"
          controls
          preload="metadata"
          src={content.url}
          aria-label={item.asset.display_name}
          onLoadedMetadata={({ currentTarget: video }) => {
            const duration = Number.isFinite(video.duration) ? assetDuration(video.duration) : null;
            const size =
              video.videoWidth && video.videoHeight
                ? `${video.videoWidth} × ${video.videoHeight}`
                : null;
            model.setMeasured([duration, size].filter(Boolean).join(' · '));
          }}
          onError={() => model.setMeasured(t(locale, 'app.assets.decodeFailed'))}
        />
      )}
      {content?.url && content.previewKind === 'audio' && (
        <audio
          className="desktop-asset-audio"
          controls
          preload="metadata"
          src={content.url}
          aria-label={item.asset.display_name}
          onLoadedMetadata={(event) => {
            const duration = event.currentTarget.duration;
            if (Number.isFinite(duration)) model.setMeasured(`${assetDuration(duration)}`);
          }}
          onError={() => model.setMeasured(t(locale, 'app.assets.decodeFailed'))}
        />
      )}
    </ModalPanel>
  );
}
