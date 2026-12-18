import { useEffect } from 'react';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import { ModalPanel } from '../components/ui/ModalPanel';
import { t, useLocale } from '../i18n';
import { DesktopMetadataDialog } from './DesktopMetadataDialog';
import { useDesktopLayerMetadata } from './useDesktopLayerMetadata';
import '../styles/pages/desktop-transcription-workspace.css';

interface Props {
  host: DesktopReadHost;
  sessionId: string;
  manuscriptId: string;
  layerId?: string;
  onReturn: () => void;
}

export function LanguageReferenceTarget(props: Props) {
  const { host, sessionId, manuscriptId, layerId, onReturn } = props;
  return layerId ? (
    <LayerReference key={layerId} {...props} layerId={layerId} />
  ) : (
    <DesktopMetadataDialog
      nested
      key={manuscriptId}
      kind="manuscript"
      host={host}
      sessionId={sessionId}
      id={manuscriptId}
      onClose={onReturn}
    />
  );
}

function LayerReference({
  host,
  sessionId,
  manuscriptId,
  layerId,
  onReturn,
}: Props & { layerId: string }) {
  const locale = useLocale();
  const { open, dialog } = useDesktopLayerMetadata(
    {
      sessionId,
      manuscriptId,
      desktopCall: host.desktopCall,
      onDismiss: onReturn,
      refresh: async () => {
        onReturn();
        await emitDesktopDomainEvent({ type: 'project.contentsChanged', sessionId });
      },
    },
    locale,
  );
  useEffect(() => {
    open(layerId);
    // The keyed dialog owns one read. Prop updates must not reset a user's draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layerId]);
  return (
    dialog ?? (
      <ModalPanel
        isOpen
        onClose={onReturn}
        title={t(locale, 'app.desktopTranscription.layerProperties')}
        closeLabel={t(locale, 'app.dashboard.close')}
      >
        <p role="status">{t(locale, 'app.workspace.loading')}</p>
      </ModalPanel>
    )
  );
}
