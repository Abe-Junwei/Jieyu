import { SaveOutcomeToast } from '../components/desktop/SaveOutcomeToast';
import type { ReactNode } from 'react';
import { FormGrid, FormActionBar } from '../components/ui/FormLayout';
import { PanelButton } from '../components/ui/PanelButton';
import { t, useLocale } from '../i18n';

export function DirectoryFormGrid({ children }: { children: ReactNode }) {
  return <FormGrid>{children}</FormGrid>;
}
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
  return (
    <FormActionBar
      title={title}
      cancel={cancel}
      disabled={saveDisabled}
      cancelDisabled={cancelDisabled}
    />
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
