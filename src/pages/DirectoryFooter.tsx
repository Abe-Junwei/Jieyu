import { SaveOutcomeToast } from '../components/desktop/SaveOutcomeToast';
import { PanelButton } from '../components/ui/PanelButton';
import { t, useLocale } from '../i18n';

export function DirectoryFooter({
  cancel,
  title,
  saveDisabled = false,
  cancelDisabled = false,
}: {
  cancel: () => void;
  title: string;
  saveDisabled?: boolean;
  cancelDisabled?: boolean;
}) {
  const locale = useLocale();
  return (
    <footer className="directory-footer">
      <PanelButton variant="ghost" onClick={cancel} disabled={cancelDisabled}>
        {t(locale, 'app.dashboard.cancel')}
      </PanelButton>
      <PanelButton type="submit" variant="primary" disabled={saveDisabled}>
        {title}
      </PanelButton>
    </footer>
  );
}

export function DirectoryRecovery({ busy, retry }: { busy: boolean; retry: () => void }) {
  const locale = useLocale();
  return (
    <footer className="form-action-bar directory-recovery">
      {!busy && <SaveOutcomeToast />}
      <PanelButton variant="primary" disabled={busy} onClick={retry}>
        {t(locale, 'app.directory.retry')}
      </PanelButton>
    </footer>
  );
}
