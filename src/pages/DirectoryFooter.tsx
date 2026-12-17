import { SaveOutcomeToast } from '../components/desktop/SaveOutcomeToast';
import { featureFlags } from '../ai/config/featureFlags';
import type { ReactNode } from 'react';
import { FormGrid, FormActionBar, FormActionButtons } from '../components/ui/FormLayout';
import { PanelButton } from '../components/ui/PanelButton';
import { t, useLocale } from '../i18n';

export function DirectoryFormGrid({ children }: { children: ReactNode }) {
  return featureFlags.desktopProjectInfoLayoutEnabled ? (
    <FormGrid>{children}</FormGrid>
  ) : (
    <div className="directory-grid">{children}</div>
  );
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
  if (featureFlags.desktopProjectInfoLayoutEnabled)
    return (
      <FormActionBar
        title={title}
        cancel={cancel}
        disabled={saveDisabled}
        cancelDisabled={cancelDisabled}
      />
    );
  return (
    <footer className="directory-footer">
      <FormActionButtons
        title={title}
        cancel={cancel}
        disabled={saveDisabled}
        cancelDisabled={cancelDisabled}
      />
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
