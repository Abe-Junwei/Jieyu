import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, type Locale } from '../i18n';
import { recipientItems, type RecipientMenu } from './desktopTranscriptionSpeakerMenuItem';
type Conflict = { id: string; index: number; startTime: number; endTime: number };
export type ParticipantPrompt =
  | { confirm: () => void; speaker: boolean }
  | { menu: RecipientMenu }
  | { conflicts: Conflict[]; locate: (row: Conflict) => void };

export function DesktopUnitRecordDialog({
  locale,
  onClose,
  prompt,
  people,
}: {
  locale: Locale;
  onClose: () => void;
  prompt: ParticipantPrompt;
  people: readonly { id: string; name: string }[];
}) {
  return (
    <ModalPanel
      isOpen
      compact
      title={t(locale, 'app.desktopTranscription.interlocutor')}
      onClose={onClose}
      bodyClassName="desktop-tx-orthography-form"
      footer={
        <>
          <PanelButton type="button" onClick={onClose}>
            {t(locale, 'app.desktopTranscription.cancel')}
          </PanelButton>
          {'confirm' in prompt && (
            <PanelButton type="button" variant="primary" onClick={prompt.confirm}>
              {t(locale, 'app.desktopTranscription.recipientReassign')}
            </PanelButton>
          )}
        </>
      }
    >
      {'conflicts' in prompt ? (
        <>
          <p>
            {tf(locale, 'app.desktopTranscription.recipientBatchConflict', {
              count: prompt.conflicts.length,
            })}
          </p>
          {prompt.conflicts.map((row) => (
            <PanelButton key={row.id} type="button" onClick={() => prompt.locate(row)}>
              {tf(locale, 'app.desktopTranscription.recipientLocate', { index: row.index })}
            </PanelButton>
          ))}
        </>
      ) : 'confirm' in prompt ? (
        <p>
          {t(
            locale,
            prompt.speaker
              ? 'app.desktopTranscription.recipientConflict'
              : 'app.desktopTranscription.speakerToRecipient',
          )}
        </p>
      ) : (
        <>
          <p>{t(locale, 'workspace.annotation.addressee')}</p>
          {recipientItems(locale, prompt.menu, people).map((item, i) => (
            <PanelButton
              key={item.id ?? i}
              type="button"
              aria-pressed={item.selectionState === 'selected'}
              onClick={() => item.onClick?.()}
            >
              {item.label}
            </PanelButton>
          ))}
          <PanelButton
            type="button"
            disabled={!prompt.menu.active}
            onClick={() => prompt.menu.scope(null)}
          >
            {t(locale, 'app.desktopTranscription.speakerClear')}
          </PanelButton>
        </>
      )}
    </ModalPanel>
  );
}
