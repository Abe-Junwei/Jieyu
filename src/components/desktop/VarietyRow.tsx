import type { ReactNode } from 'react';
import { t, useLocale } from '../../i18n';
import { IconTipButton } from '../ui/IconTip';
import { JieyuIcon } from '../ui/JieyuIcon';
import { PanelButton } from '../ui/PanelButton';

export function VarietyRow({
  name,
  action,
  children,
}: {
  name: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}) {
  const locale = useLocale();
  return (
    <div className="creation-dialect">
      <div className="creation-dialect-row">
        <span className="creation-kind">{t(locale, 'app.creation.dialect')}</span>
        {name}
        {action}
      </div>
      {children}
    </div>
  );
}

export function AddLocalVariety({
  label,
  compact,
  ...trigger
}: {
  label: string;
  compact: boolean;
  id?: string;
  name?: string;
  disabled: boolean;
  onClick: () => void;
}) {
  const locale = useLocale();
  return compact ? (
    <IconTipButton {...trigger} label={label} className="icon-btn">
      <JieyuIcon name="Plus" />
    </IconTipButton>
  ) : (
    <PanelButton variant="subtle" size="compact" {...trigger} aria-label={label}>
      {t(locale, 'app.directory.addVernacular')}
    </PanelButton>
  );
}
