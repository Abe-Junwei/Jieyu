import { featureFlags } from '../ai/config/featureFlags';
import { RulePanel, RuleActions } from './RulePanel';
import { QingEmpty } from '../components/QingEmpty';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { DesktopSchemes } from './DesktopSchemes';
import { t, useLocale } from '../i18n';
import { PanelButton } from '../components/ui/PanelButton';
import type { DirectoryContext } from './projectDirectoryTypes';
export function SchemeCatalog({
  context,
  parts,
  inDirectory = true,
  selected,
  select,
}: {
  context: DirectoryContext;
  parts: string[];
  /** ADR-0204: new orthographies only for project-directory languages. */
  inDirectory?: boolean;
  selected: string;
  select: (value: string) => void;
}) {
  const locale = useLocale();
  const { model, language, edit } = context;
  const schemes = model.schemes?.filter((s) => s.languageId === language.id);

  const source = schemes.find((s) => s.id === selected) ?? schemes[0];
  const enabled =
    featureFlags.desktopProjectInfoLayoutEnabled && featureFlags.desktopOrthographyRulesEnabled;
  if (enabled && source && context.editing.startsWith('rules'))
    return <RulePanel {...{ source, context, schemes }} />;
  const empty =
    inDirectory && !schemes.length && !context.editing && !context.failure && !model.recordOpen;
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
                variant="subtle"
                icon="Plus"
                data-create-scheme
                disabled={model.recordOpen || !inDirectory}
                onClick={() => edit('new')}
              >
                {t(locale, 'app.directory.newScheme')}
              </PanelButton>
              {enabled && source && <RuleActions context={context} />}
            </div>
          </header>
          {!inDirectory && (
            <p className="language-binding-hint" data-scheme-outside>
              {t(locale, 'app.directory.schemeOutsideDirectory')}
            </p>
          )}
          {!schemes.length && !empty && inDirectory && (
            <p className="language-binding-hint">{t(locale, 'app.directory.schemeEmpty')}</p>
          )}
        </div>
      )}
      {empty && <QingEmpty scene="orthography" copy />}
      <DesktopSchemes {...context} selected={selected} select={select} />
    </>
  );
}
