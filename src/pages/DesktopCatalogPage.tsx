import { PanelFeedback } from '../components/ui/PanelFeedback';
import '../styles/pages/desktop-project-read.css';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { projectLanguagePaths } from './projectLanguagePaths';
import { QingEmpty } from '../components/QingEmpty';
import { useRef } from 'react';
import { DesktopClosedProject } from './DesktopReadEmpty';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import { t, useLocale } from '../i18n';
import { useDesktopSpeakerCatalog } from './useDesktopSpeakerCatalog';

export type DesktopCatalogSection = 'language' | 'orthography' | 'bridge' | 'structure';

export function DesktopCatalogPage(props: {
  host: DesktopReadHost;
  section: DesktopCatalogSection;
}) {
  const locale = useLocale();
  const sessionId = readOpenProjectSession();
  if (sessionId === null) {
    return (
      <section className="desktop-project-read" data-testid="desktop-catalog-page">
        <DesktopClosedProject />
      </section>
    );
  }
  if (props.section === 'structure') {
    return (
      <section className="desktop-project-read" data-testid="desktop-catalog-page">
        <p>{t(locale, 'app.desktopRead.structuralTemplatesStay')}</p>
      </section>
    );
  }
  return (
    <DesktopCatalogEditor
      key={sessionId}
      host={props.host}
      sessionId={sessionId}
      section={props.section}
    />
  );
}

function DesktopCatalogEditor(props: {
  host: DesktopReadHost;
  sessionId: string;
  section: Exclude<DesktopCatalogSection, 'structure'>;
}) {
  const locale = useLocale();
  const catalog = useDesktopSpeakerCatalog(
    props.host,
    props.sessionId,
    props.section === 'orthography',
  );
  const paths = projectLanguagePaths(catalog.languages, locale);
  const languageRef = useRef<HTMLInputElement>(null);
  const scriptRef = useRef<HTMLInputElement>(null);
  const rulesRef = useRef<HTMLInputElement>(null);
  const language = catalog.languages.find((item) => item.id === catalog.languageId) ?? null;
  const orthography =
    catalog.orthographies.find((item) => item.id === catalog.orthographyId) ?? null;
  const bridge = catalog.bridges.find((item) => item.id === catalog.bridgeId) ?? null;

  return (
    <section className="desktop-project-read" data-testid="desktop-catalog-page">
      {catalog.error.length > 0 ? (
        <PanelFeedback level="error" role="alert">
          {catalog.error}
        </PanelFeedback>
      ) : null}
      {catalog.loaded &&
        !catalog.error &&
        props.section === 'orthography' &&
        !catalog.orthographies.length && <QingEmpty scene="orthography" variant="catalog" copy />}
      {catalog.loaded &&
        !catalog.error &&
        props.section === 'bridge' &&
        !catalog.bridges.length && <QingEmpty scene="bridge" copy />}
      {props.section === 'language' ? (
        <div className="desktop-project-read-units">
          {catalog.languages.map((item) => (
            <PanelButton
              key={item.id}
              type="button"
              variant="choice"
              aria-current={item.id === catalog.languageId ? 'true' : 'false'}
              onClick={() => catalog.selectLanguage(item.id)}
            >
              {paths.get(item.id)?.path ?? item.id}
            </PanelButton>
          ))}
          {language === null ? null : (
            <>
              <FormField label={t(locale, 'app.desktopRead.languageName')}>
                <input ref={languageRef} key={language.id} defaultValue={language.name.zh ?? ''} />
              </FormField>
              <PanelButton
                type="button"
                onClick={() => {
                  void catalog.saveLanguage(language.id, languageRef.current?.value ?? '');
                }}
              >
                {t(locale, 'app.desktopRead.saveLanguage')}
              </PanelButton>
            </>
          )}
        </div>
      ) : null}
      {props.section === 'orthography' ? (
        <div className="desktop-project-read-units">
          {catalog.orthographies.map((item) => (
            <PanelButton
              key={item.id}
              type="button"
              variant="choice"
              aria-current={item.id === catalog.orthographyId ? 'true' : 'false'}
              onClick={() => catalog.selectOrthography(item.id)}
            >
              {catalog.languages.length > 1 && (
                <>
                  {catalog.languages.find((row) => row.id === item.languageId)?.name[locale] ??
                    catalog.languages.find((row) => row.id === item.languageId)?.name.zh ??
                    item.languageId}{' '}
                  ·{' '}
                </>
              )}
              {item.scriptTag}
            </PanelButton>
          ))}
          {orthography === null ? null : (
            <>
              <FormField label={t(locale, 'app.desktopRead.scriptTag')}>
                <input ref={scriptRef} key={orthography.id} defaultValue={orthography.scriptTag} />
              </FormField>
              <PanelButton
                type="button"
                onClick={() => {
                  void catalog.saveOrthography(orthography.id, scriptRef.current?.value ?? '');
                }}
              >
                {t(locale, 'app.desktopRead.saveOrthography')}
              </PanelButton>
            </>
          )}
        </div>
      ) : null}
      {props.section === 'bridge' ? (
        <div className="desktop-project-read-units">
          {catalog.bridges.map((item) => (
            <PanelButton
              key={item.id}
              type="button"
              variant="choice"
              aria-current={item.id === catalog.bridgeId ? 'true' : 'false'}
              onClick={() => catalog.selectBridge(item.id)}
            >
              {item.engine}
            </PanelButton>
          ))}
          {bridge === null ? null : (
            <>
              <FormField label={t(locale, 'app.desktopRead.bridgeRules')}>
                <input
                  ref={rulesRef}
                  key={`${bridge.id}:${JSON.stringify(bridge.rules)}`}
                  defaultValue={JSON.stringify(bridge.rules)}
                />
              </FormField>
              <PanelButton
                type="button"
                onClick={() => {
                  void catalog.saveBridge(bridge.id, rulesRef.current?.value ?? '');
                }}
              >
                {t(locale, 'app.desktopRead.saveBridge')}
              </PanelButton>
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}
