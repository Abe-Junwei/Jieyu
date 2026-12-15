import type { ReactNode } from 'react';
import { PanelButton } from './PanelButton';
import { t, useLocale } from '../../i18n';
import '../../styles/foundation/form-layout.css';

export function FormGrid({ children }: { children: ReactNode }) {
  return (
    <div className="form-layout-container">
      <div className="form-grid">{children}</div>
    </div>
  );
}

export function FormSectionHeading({ children }: { children: ReactNode }) {
  return <h3 className="form-section-heading">{children}</h3>;
}

export function FormInlineRow({
  title,
  children,
  actions,
}: {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="form-layout-container">
      <div className="form-inline-row" role="group" aria-label={title}>
        <span className="form-inline-label">{title}</span>
        <div>{children}</div>
        {actions && <div className="form-inline-actions">{actions}</div>}
      </div>
    </div>
  );
}

export function FormActionBar({
  form,
  status,
  cancel,
  disabled,
  title,
}: {
  form?: string;
  status?: ReactNode;
  cancel: () => void;
  disabled: boolean;
  title?: string;
}) {
  const locale = useLocale();
  return (
    <footer className="form-action-bar">
      <div role="status">{status}</div>
      <PanelButton variant="ghost" onClick={cancel} disabled={disabled}>
        {t(locale, 'app.dashboard.cancel')}
      </PanelButton>
      <PanelButton type="submit" form={form} variant="primary" disabled={disabled}>
        {title ?? t(locale, 'app.metadata.saveChanges')}
      </PanelButton>
    </footer>
  );
}
