import type { DesktopReadHost } from '../../desktop/projectReadHost';
import type { SelectedCreationLanguage } from '../../pages/desktopProjectCreationDraft';
import { t, tf, useLocale } from '../../i18n';
import { PanelButton } from '../ui/PanelButton';
import { DesktopCreationLanguageField } from './DesktopCreationLanguageField';

export function ProjectCreationDialects({
  host,
  name,
  selected,
  disabled,
  onChange,
  onRegister,
}: {
  host: DesktopReadHost;
  name: string;
  selected: SelectedCreationLanguage[];
  disabled: boolean;
  onChange: (rows: SelectedCreationLanguage[]) => void;
  onRegister: () => void;
}) {
  const locale = useLocale();
  return (
    <>
      <DesktopCreationLanguageField
        host={host}
        label={tf(locale, 'app.creation.dialectsOf', { name })}
        selected={selected}
        local={[]}
        disabled={disabled}
        compact
        onChange={onChange}
      />
      <PanelButton variant="ghost" disabled={disabled} onClick={onRegister}>
        {t(locale, 'app.creation.registerDialect')}
      </PanelButton>
    </>
  );
}
