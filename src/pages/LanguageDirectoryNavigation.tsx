import { useState, type ReactNode } from 'react';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { t, tf, useLocale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';
import { DirectoryDisclosure } from './DirectoryDisclosure';
import type { DirectoryContext } from './DesktopLanguageDirectory';

export function LanguageDirectoryNavigation({
  tab,
  options,
  selected,
  choose,
  model,
  edit,
  locked,
  roles,
  schemeId,
  selectScheme,
}: {
  tab: 'languages' | 'orthographies' | 'usage' | 'distribution';
  options: { id: string; label: string; path: string }[];
  selected: string;
  choose: (key: string) => void;
  model: DirectoryContext['model'];
  edit: DirectoryContext['edit'];
  locked: boolean;
  roles: ReactNode;
  schemeId: string;
  selectScheme: (key: string) => void;
}) {
  const [query, setQuery] = useState('');
  const locale = useLocale();
  const schemes = model.schemes.filter((s) => s.languageId === selected);
  const languageTab = tab === 'languages';
  const schemesTab = tab === 'orthographies';
  return (
    <aside data-tab={tab}>
      {schemesTab && (
        <FormField label={t(locale, 'app.directory.select')}>
          <select value={selected} disabled={locked} onChange={(e) => choose(e.target.value)}>
            {options.map((o) => (
              <option value={o.id} key={o.id}>
                {o.path}
              </option>
            ))}
          </select>
        </FormField>
      )}
      {(languageTab || schemesTab) && (
        <header>
          <h2>{t(locale, languageTab ? 'app.info.catalog' : 'app.directory.orthographies')}</h2>
          <PanelButton disabled={locked} onClick={() => edit(languageTab ? 'register' : 'new')}>
            {t(locale, languageTab ? 'app.directory.add' : 'app.directory.newScheme')}
          </PanelButton>
        </header>
      )}
      {schemesTab ? (
        <>
          <div className="directory-options">
            {schemes.map((s) => (
              <PanelButton
                key={s.id}
                className="directory-choice"
                disabled={locked}
                aria-current={s.id === schemeId}
                onClick={() => selectScheme(s.id)}
              >
                <span className="directory-node">
                  {dashboardTitle(s.name, locale)}
                  <small>{s.scriptTag}</small>
                </span>
              </PanelButton>
            ))}
          </div>
          {!!schemes.length && (
            <div className="directory-narrow">
              <FormField label={t(locale, 'app.directory.current')}>
                <select
                  value={schemeId}
                  disabled={locked}
                  onChange={(e) => selectScheme(e.target.value)}
                >
                  {schemes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {dashboardTitle(s.name, locale)} · {s.scriptTag}
                    </option>
                  ))}
                </select>
              </FormField>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="directory-options">
            <FormField label={t(locale, 'app.directory.select')}>
              <input
                disabled={locked}
                type="search"
                placeholder={t(locale, 'app.directory.search')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </FormField>
            {options
              .filter((o) => o.path.toLowerCase().includes(query.toLowerCase()))
              .map((o) => {
                const memberRoles = (['objectLanguages', 'workingLanguages'] as const).filter((k) =>
                  model.snapshot?.[k].some((row) => row.languageId === o.id),
                );
                return (
                  <PanelButton
                    className="directory-choice"
                    key={o.id}
                    aria-current={selected === o.id}
                    disabled={locked}
                    title={o.path}
                    onClick={() => choose(o.id)}
                  >
                    <span
                      className="directory-node"
                      data-depth={Math.min(o.path.split(' / ').length - 1, 5)}
                    >
                      {o.label}
                    </span>
                    {languageTab && (
                      <small>
                        {memberRoles.map((k) => t(locale, `app.workspace.${k}`)).join(' · ')}
                      </small>
                    )}
                  </PanelButton>
                );
              })}
          </div>
          {languageTab && !locked && (
            <DirectoryDisclosure
              title={t(locale, 'app.directory.role')}
              caption={tf(locale, 'app.info.roleCounts', {
                object: model.lists.object.length,
                working: model.lists.working.length,
              })}
            >
              {roles}
            </DirectoryDisclosure>
          )}
        </>
      )}
    </aside>
  );
}
