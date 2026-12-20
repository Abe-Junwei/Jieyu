import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { IconTipTrigger } from './IconTip';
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

type FormActions = {
  cancelTitle?: string;
  form?: string;
  onSave?: () => void;
  cancel: () => void;
  disabled: boolean;
  cancelDisabled?: boolean;
  title?: string;
};

export function FormActionButtons({
  cancelTitle,
  form,
  onSave,
  cancel,
  disabled,
  cancelDisabled = disabled,
  title,
}: FormActions) {
  const locale = useLocale();
  return (
    <>
      <PanelButton
        data-form-command="cancel"
        variant="ghost"
        onClick={cancel}
        disabled={cancelDisabled}
      >
        {cancelTitle ?? t(locale, 'app.dashboard.cancel')}
      </PanelButton>
      <PanelButton
        data-form-command="submit"
        type={onSave ? 'button' : 'submit'}
        onClick={onSave}
        form={form}
        variant="primary"
        disabled={disabled}
      >
        {title ?? t(locale, 'app.metadata.saveChanges')}
      </PanelButton>
    </>
  );
}

export function FormActionBar({
  dirty,
  status,
  ...actions
}: FormActions & {
  /** Direct editors pass dirty. Explicit editors always need an exit, even before a change. */
  dirty?: boolean;
  status?: ReactNode;
}) {
  if (dirty === false) return null;
  return (
    <footer className="form-action-bar">
      <div role="status">{status}</div>
      <FormActionButtons {...actions} />
    </footer>
  );
}

export function FormSaveStatus({
  error,
  pending,
  message,
}: {
  error?: string | undefined;
  pending?: string | undefined;
  message?: string | undefined;
}) {
  return (
    <>
      {error && (
        <span className="dialog-field-error" tabIndex={-1} role="alert">
          {error}
        </span>
      )}
      {pending && <span className="form-pending">{pending}</span>}
      {!pending && !error && message}
    </>
  );
}

export function FormListRow({
  children,
  action,
  label,
  onAction,
  disabledReason,
  keepVisible = false,
}: {
  children: ReactNode;
  action: ReactNode;
  label: string;
  onAction: () => void;
  disabledReason?: string | undefined;
  keepVisible?: boolean;
}) {
  const button = (
    <PanelButton
      variant="subtle"
      size="compact"
      className="form-list-action"
      data-persistent={keepVisible}
      aria-disabled={!!disabledReason}
      aria-label={label}
      aria-description={disabledReason}
      onClick={() => {
        if (!disabledReason) onAction();
      }}
    >
      {action}
    </PanelButton>
  );
  return (
    <li className="form-list-row">
      <div>{children}</div>
      {disabledReason ? <IconTipTrigger label={disabledReason}>{button}</IconTipTrigger> : button}
    </li>
  );
}

export function FormDeleteConfirmation({
  title,
  description,
  confirm,
  blocked,
  onCancel,
  onConfirm,
}: {
  title: string;
  description: string;
  confirm: string;
  blocked: boolean | 'referenced';
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const locale = useLocale();
  const cancel = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => cancel.current?.focus(), []);
  const id = useId();
  return (
    <form
      className="form-delete-confirmation"
      aria-labelledby={id}
      onSubmit={(event) => {
        event.preventDefault();
        if (!blocked) onConfirm();
      }}
    >
      <h2 id={id}>{title}</h2>
      <p id={id + '-description'}>{description}</p>
      <footer className="form-delete-actions">
        <PanelButton ref={cancel} variant="subtle" onClick={onCancel}>
          {t(locale, 'app.dashboard.cancel')}
        </PanelButton>
        {blocked !== 'referenced' && (
          <PanelButton
            variant="danger-subtle"
            type="submit"
            disabled={blocked}
            aria-describedby={id + '-description'}
          >
            {confirm}
          </PanelButton>
        )}
      </footer>
    </form>
  );
}
