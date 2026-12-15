import { useId } from 'react';
import { PanelButton } from '../components/ui/PanelButton';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { t, tf, useLocale } from '../i18n';

export function LanguageDirectoryRowActions({
  name,
  disabled,
  onAction,
}: {
  name: string;
  disabled: boolean;
  onAction: () => void;
}) {
  const locale = useLocale();
  const menu = useId();
  const label = tf(locale, 'app.directory.rowActions', { name });
  return (
    <div className="directory-tree-actions">
      <PanelButton
        variant="ghost"
        size="compact"
        aria-label={label}
        disabled={disabled}
        popoverTarget={menu}
      >
        <JieyuIcon name="MoreVertical" className={JIEYU_ICON_INLINE} />
      </PanelButton>
      <div
        id={menu}
        popover="auto"
        className="desktop-action-menu directory-tree-menu"
        role="group"
        aria-label={label}
      >
        <PanelButton
          type="button"
          popoverTarget={menu}
          popoverTargetAction="hide"
          onClick={onAction}
        >
          {t(locale, 'app.directory.edit')}
        </PanelButton>
      </div>
    </div>
  );
}
