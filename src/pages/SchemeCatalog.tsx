import { QingEmpty, useQingEmpty } from '../components/QingEmpty';
import { JieyuIcon } from '../components/ui/JieyuIcon';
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
  const qing = useQingEmpty();
  const { model, language, edit } = context;
  const schemes = model.schemes?.filter((s) => s.languageId === language.id);

  const empty =
    qing && !schemes.length && !context.editing && !context.failure && !model.recordOpen;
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
                disabled={model.recordOpen}
                onClick={() => edit('new')}
              >
                {t(locale, 'app.directory.newScheme')}
              </PanelButton>
            </div>
          </header>
          {!schemes.length && !empty && (
            <p className="language-binding-hint">{t(locale, 'app.directory.schemeEmpty')}</p>
          )}
        </div>
      )}
      {empty && <QingEmpty scene="orthography" copy />}
      <DesktopSchemes {...context} selected={selected} select={select} />
    </>
  );
}
