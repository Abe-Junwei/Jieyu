import { PanelButton } from '../components/ui/PanelButton';
import { t, type Locale } from '../i18n';
import type { RecipientMenu } from './desktopTranscriptionSpeakerMenuItem';

export function RosterStatus({ locale, menu }: { locale: Locale; menu: RecipientMenu }) {
  if (!menu.retryRoster)
    return (
      <div className="interlocutor-meta" role="status">
        {t(locale, menu.rosterLoading ? 'app.workspace.loading' : 'app.interlocutor.noResults')}
      </div>
    );
  return (
    <div className="interlocutor-meta">
      <span role="alert">{t(locale, 'app.interlocutor.rosterFailed')}</span>
      <PanelButton
        data-retry-roster
        className="interlocutor-command"
        variant="subtle"
        size="compact"
        onClick={(event) => {
          event.currentTarget.closest('.interlocutor-picker')?.querySelector('input')?.focus();
          menu.retryRoster?.();
        }}
      >
        {t(locale, 'app.interlocutor.retry')}
      </PanelButton>
    </div>
  );
}
