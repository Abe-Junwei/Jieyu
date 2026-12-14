import type { ReactNode } from 'react';
import { PanelButton } from '../components/ui/PanelButton';
import { t, useLocale } from '../i18n';

export function DirectoryFooter({
  cancel,
  title,
  heading,
  saveDisabled = false,
  cancelDisabled = false,
}: {
  cancel: () => void;
  title: string;
  heading?: ReactNode;
  saveDisabled?: boolean;
  cancelDisabled?: boolean;
}) {
  const locale = useLocale();
  return (
    <footer className={heading ? 'directory-footer directory-edit-actions' : 'directory-footer'}>
      {heading && <h2>{heading}</h2>}
      <PanelButton variant="ghost" onClick={cancel} disabled={cancelDisabled}>
        {t(locale, 'app.dashboard.cancel')}
      </PanelButton>
      <PanelButton type="submit" variant="primary" disabled={saveDisabled}>
        {title}
      </PanelButton>
    </footer>
  );
}
