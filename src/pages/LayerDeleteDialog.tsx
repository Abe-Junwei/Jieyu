import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, type Locale } from '../i18n';
import { layerLabel } from './DesktopTranscriptionLayerRows';
import type { ContextLayer } from './DesktopTranscriptionLayerList';

export function LayerDeleteDialog({
  locale,
  layer,
  dependents,
  childrenCount,
  onClose,
  onDelete,
}: {
  locale: Locale;
  layer: ContextLayer;
  dependents: ContextLayer[];
  childrenCount: number;
  onClose: () => void;
  onDelete: () => void;
}) {
  const blocked = dependents.length > 0;
  const spelling =
    layer.contentType === 'transcription' &&
    layer.tierType === 'symbolic-association' &&
    layer.modality !== 'audio';
  const name = layerLabel(layer.name, locale, layer.id);
  return (
    <ModalPanel
      isOpen
      onClose={onClose}
      title={tf(
        locale,
        blocked
          ? 'app.desktopTranscription.layerBlockedTitle'
          : 'app.desktopTranscription.layerDeleteTitle',
        { name },
      )}
      footerClassName="desktop-tx-layer-delete__footer"
      footer={
        <>
          <PanelButton type="button" variant="subtle" onClick={onClose}>
            {t(
              locale,
              blocked ? 'app.desktopTranscription.notesClose' : 'app.desktopTranscription.cancel',
            )}
          </PanelButton>
          {!blocked && (
            <PanelButton type="button" variant="danger" onClick={onDelete}>
              {t(locale, 'app.desktopTranscription.layerDelete')}
            </PanelButton>
          )}
        </>
      }
    >
      {blocked ? (
        <>
          <p className="desktop-tx-layer-delete__note">
            {t(locale, 'app.desktopTranscription.layerBlockedNames')}
          </p>
          <strong>
            {dependents
              .map((item) => layerLabel(item.name, locale, item.id))
              .join(locale.startsWith('zh') ? '、' : ', ')}
          </strong>
        </>
      ) : (
        <>
          <strong>
            {t(
              locale,
              spelling
                ? 'app.desktopTranscription.layerDeleteIntro'
                : 'app.desktopTranscription.layerDeleteContent',
            )}
          </strong>
          <p className="desktop-tx-layer-delete__note">
            {spelling && !childrenCount
              ? t(locale, 'app.desktopTranscription.layerDeleteShared')
              : tf(locale, 'app.desktopTranscription.layerDeleteCounts', {
                  count: layer.contentCount,
                  children: childrenCount,
                })}
          </p>
          <p className="desktop-tx-layer-delete__note">
            {t(locale, 'app.desktopTranscription.layerDeleteUndo')}
          </p>
        </>
      )}
    </ModalPanel>
  );
}
