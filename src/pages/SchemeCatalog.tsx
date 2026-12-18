import { JieyuIcon } from '../components/ui/JieyuIcon';
import { LanguageProfileMenu } from './LanguageDirectoryRowActions';
import { featureFlags } from '../ai/config/featureFlags';
import { DesktopSchemes } from './DesktopSchemes';
import { t, useLocale } from '../i18n';
import { PanelButton } from '../components/ui/PanelButton';
import type { DirectoryContext } from './projectDirectoryTypes';
export function SchemeCatalog({
  context,
  parts,
  selected,
  select,
}: {
  context: DirectoryContext;
  parts: string[];
  selected: string;
  select: (value: string) => void;
}) {
  const locale = useLocale();
  const { model, language, edit } = context;
  const schemes = model.schemes?.filter((s) => s.languageId === language.id);

  return (
    <>
      {!context.editing && (
        <div className="scheme-catalog">
          <header>
            <h2 className="scheme-path">
              {parts.map((part, index) => (
                <span key={index}>
                  {index > 0 && <JieyuIcon name="ChevronRight" />}
                  {part}
                </span>
              ))}
            </h2>
            <div className="info-actions">
              <PanelButton
                variant="ghost"
                data-create-scheme
                disabled={model.recordOpen}
                onClick={() => edit('new')}
              >
                {t(locale, 'app.directory.newScheme')}
              </PanelButton>
              {featureFlags.desktopProjectInfoLayoutEnabled && schemes.length > 0 && (
                <LanguageProfileMenu
                  scheme
                  name={context.label}
                  disabled={model.recordOpen}
                  onAction={() => edit('removeScheme')}
                />
              )}
            </div>
          </header>
          {!schemes.length && (
            <p className="language-binding-hint">{t(locale, 'app.directory.schemeEmpty')}</p>
          )}
        </div>
      )}
      <DesktopSchemes {...context} selected={selected} select={select} />
    </>
  );
}
