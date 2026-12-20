import { useState } from 'react';
import type { AssetCandidateView, ParticipantEvidence } from '../app/desktopProjectReadPageAccess';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, useLocale } from '../i18n';
import { assetDialogClasses } from './DesktopAssetPreview';
import { formatPlaybackTime } from './desktopPlaybackPreferences';
import { fieldLabel, type FieldProps } from './ParticipantFieldsModel';
import { useDesktopAssetPreviewController } from './useDesktopAssetPreviewController';

type PreviewProps = {
  host: DesktopReadHost;
  sessionId: string;
  entry: ParticipantEvidence;
};

function stopOnDetach(media: HTMLMediaElement | null) {
  return () => {
    if (media && !media.paused) media.pause();
  };
}

function PreviewContent({
  host,
  sessionId,
  entry,
  name,
  onError,
}: PreviewProps & { name: string; onError: () => void }) {
  const locale = useLocale();
  const { preview, failed, retry } = useDesktopAssetPreviewController(
    host,
    sessionId,
    entry.assetId,
  );
  if (failed)
    return (
      <>
        <p role="alert">{t(locale, 'app.assets.previewFailed')}</p>
        <PanelButton variant="subtle" icon="RotateCcw" onClick={retry}>
          {t(locale, 'app.dashboard.retry')}
        </PanelButton>
      </>
    );
  if (!preview) return <p role="status">{t(locale, 'app.assets.checking')}</p>;
  if (preview.status !== 'ready')
    return <p role="alert">{t(locale, `app.assets.${preview.status}`)}</p>;
  const { previewKind, url } = preview;
  if (!url || !previewKind) return <p role="status">{fieldLabel(locale, 'unsupported')}</p>;
  if (previewKind === 'image')
    return <img className="desktop-asset-image" src={url} alt={name} onError={onError} />;
  const Media = previewKind;
  const start = (entry.startMs ?? 0) / 1000;
  const end = entry.endMs === null ? Infinity : entry.endMs / 1000;
  return (
    <Media
      ref={stopOnDetach}
      className={previewKind === 'audio' ? 'desktop-asset-audio' : 'desktop-asset-video'}
      controls
      preload="metadata"
      aria-label={name}
      src={url}
      onLoadedMetadata={({ currentTarget }) => {
        if (entry.startMs !== null) currentTarget.currentTime = start;
      }}
      onPlay={({ currentTarget }) => {
        if (currentTarget.currentTime < start || currentTarget.currentTime >= end)
          currentTarget.currentTime = start;
      }}
      onTimeUpdate={({ currentTarget }) => {
        if (currentTarget.currentTime < start) currentTarget.currentTime = start;
        if (currentTarget.currentTime >= end) {
          currentTarget.pause();
          if (currentTarget.currentTime > end) currentTarget.currentTime = end;
        }
      }}
      onError={onError}
    />
  );
}

export function ParticipantFieldsPreview({
  original,
  pending,
  onClose,
  onEdit,
  ...props
}: PreviewProps & {
  pending: AssetCandidateView | undefined;
  original: FieldProps['detail']['assets'][number] | undefined;
  onClose: () => void;
  onEdit: () => void;
}) {
  const locale = useLocale();
  const { entry } = props;
  const local = entry.local?.kind === 'new' ? entry.local : null;
  const [decodeFailed, setDecodeFailed] = useState(false);
  return (
    <ModalPanel
      isOpen
      hideCloseButton
      {...assetDialogClasses}
      title={fieldLabel(locale, 'proof')}
      onClose={onClose}
      closeLabel={t(locale, 'app.dashboard.close')}
      footer={
        <>
          <PanelButton variant="subtle" onClick={onClose}>
            {t(locale, 'app.dashboard.close')}
          </PanelButton>
          {(original || (local && pending)) && (
            <PanelButton variant="subtle" onClick={onEdit}>
              {fieldLabel(locale, 'editLink')}
            </PanelButton>
          )}
        </>
      }
    >
      <p className="dashboard-info-name">
        {local?.displayName ?? original?.label ?? entry.assetId}
        {entry.startMs !== null &&
          entry.endMs !== null &&
          ` · ${formatPlaybackTime(entry.startMs / 1000)} – ${formatPlaybackTime(entry.endMs / 1000)}`}
      </p>
      {local && pending ? (
        <div className="participant-proof-options">
          <strong>
            {fieldLabel(locale, 'pendingImport')} · {pending.filename}
          </strong>
          {local.sourceText && (
            <div>
              {fieldLabel(locale, 'sourceLabel')} · {local.sourceText}
            </div>
          )}
          {entry.startMs == null && <div>{fieldLabel(locale, 'whole')}</div>}
          <div>{fieldLabel(locale, 'sensitivityConfirmed')}</div>
          <div>{fieldLabel(locale, 'copyHint')}</div>
        </div>
      ) : !original ? (
        <p role="alert">{t(locale, 'app.assets.corrupt')}</p>
      ) : decodeFailed ? (
        <>
          <p role="alert">{t(locale, 'app.assets.decodeFailed')}</p>
          <PanelButton variant="subtle" icon="RotateCcw" onClick={() => setDecodeFailed(false)}>
            {t(locale, 'app.dashboard.retry')}
          </PanelButton>
        </>
      ) : (
        <PreviewContent {...props} name={original.label} onError={() => setDecodeFailed(true)} />
      )}
    </ModalPanel>
  );
}
