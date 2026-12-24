import { matchesLanguage } from '../desktop/languagePaths';
import { MotionRows } from '../components/ui/MotionRows';
import { useState, type RefObject } from 'react';
import { listedLanguages } from './languageDirectoryOptions';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { t, tf, useLocale } from '../i18n';
import { LanguageDirectoryRowActions } from './LanguageDirectoryRowActions';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import type { DirectoryContext } from './DesktopLanguageDirectory';

export function LanguageDirectoryNavigation({
  tab,
  options,
  staged = [],
  selected,
  choose,
  model,
  edit,
  locked,
  unavailable = false,
  directoryRef,
  layout,
}: {
  tab: 'languages' | 'orthographies' | 'usage' | 'distribution';
  staged?: string[];
  options: {
    id: string;
    parent: string | null;
    label: string;
    path: string;
    parts: string[];
    terms?: string[];
  }[];
  selected: string;
  choose: (key: string) => void;
  model: Pick<DirectoryContext['model'], 'lists'> &
    Partial<Pick<DirectoryContext['model'], 'schemes'>>;
  layout?: import('./DesktopLanguageDirectory').InfoDirectoryLayout | undefined;
  edit: DirectoryContext['edit'];
  locked: boolean;
  unavailable?: boolean;
  directoryRef: RefObject<HTMLElement | null>;
}) {
  const [query, setQuery] = useState('');
  const keep = new Set([
    selected,
    ...[...model.lists.object, ...model.lists.working].map((row) => row.language.draftId ?? ''),
  ]);
  const visible = listedLanguages(options, keep).filter(
    (item) => !query.trim() || matchesLanguage(query, [item.path, ...(item.terms ?? [])]),
  );
  const locale = useLocale();
  const languageTab = tab === 'languages';
  const schemesTab = tab === 'orthographies';
  return (
    <aside ref={directoryRef} data-tab={tab} data-legacy={!layout}>
      <MotionRows
        root={directoryRef}
        selector=".directory-tree-row"
        animateExit={false}
        scope={JSON.stringify([tab, query])}
        order={JSON.stringify(visible.map((item) => item.id))}
      />
      {(layout || languageTab || schemesTab) && (
        <header>
          <h2>
            {t(
              locale,
              layout && !schemesTab
                ? languageTab
                  ? 'app.metadata.projectLanguages'
                  : `app.directory.${tab}`
                : 'app.info.catalog',
            )}
          </h2>
          {languageTab && !layout && (
            <PanelButton
              variant="ghost"
              disabled={locked || unavailable}
              onClick={() => edit('register')}
            >
              {t(locale, 'app.directory.add')}
            </PanelButton>
          )}
        </header>
      )}
      <div className="directory-options">
        {!layout && !languageTab && !schemesTab && (
          <FormField label={t(locale, 'app.directory.select')}>
            <input
              disabled={locked}
              type="search"
              placeholder={t(locale, 'app.directory.search')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </FormField>
        )}
        {visible.map((o) => {
          const profile = layout?.profiles.get(o.id)?.profile;
          const count = schemesTab
            ? model.schemes?.filter((s) => s.languageId === o.id).length
            : tab === 'distribution'
              ? profile?.places.length
              : profile?.observations.length;
          const memberRoles = (['object', 'working'] as const).filter((k) =>
            model.lists[k].some((row) => row.language.draftId === o.id),
          );
          return (
            <div className="directory-tree-row" key={o.id} data-selected={selected === o.id}>
              <PanelButton
                className="directory-choice"
                data-node={o.id}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
                  const step = event.key === 'ArrowDown' ? 1 : -1;
                  const target = visible[visible.indexOf(o) + step]?.id;
                  event.preventDefault();
                  if (target)
                    directoryRef.current
                      ?.querySelector<HTMLElement>(`[data-node="${CSS.escape(target)}"]`)
                      ?.focus();
                }}
                aria-current={selected === o.id}
                disabled={locked || staged.includes(o.id)}
                title={o.path}
                onClick={() => choose(o.id)}
              >
                <span className="directory-node">{o.path}</span>
                {layout && !languageTab && (
                  <small>
                    {count
                      ? tf(
                          locale,
                          schemesTab
                            ? 'app.info.schemes'
                            : tab === 'distribution'
                              ? 'app.info.places'
                              : 'app.info.records',
                          { count },
                        )
                      : '—'}
                  </small>
                )}
                {languageTab && (
                  <small>
                    {staged.includes(o.id)
                      ? t(locale, 'app.directory.pendingVariety')
                      : memberRoles
                          .map((k) => t(locale, `app.workspace.${k}Languages`))
                          .join(' · ')}
                  </small>
                )}
              </PanelButton>
              {languageTab && !layout && (
                <LanguageDirectoryRowActions
                  name={o.path}
                  disabled={locked || unavailable}
                  onAction={() => edit('delete/' + o.id)}
                />
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}

export function DirectoryReturn({
  directoryRef,
  scroll,
  back,
}: {
  directoryRef: RefObject<HTMLElement | null>;
  scroll: RefObject<number>;
  back: () => void;
}) {
  const locale = useLocale();
  return (
    <PanelButton
      aria-label={t(locale, 'app.directory.backToDirectory')}
      title={t(locale, 'app.directory.backToDirectory')}
      className="directory-narrow directory-return"
      variant="ghost"
      onClick={() => {
        back();
        requestAnimationFrame(() => {
          const aside = directoryRef.current;
          aside?.closest('.project-info-scroll')?.scrollTo({ top: scroll.current });
          const target =
            aside?.querySelector<HTMLElement>('.directory-choice[aria-current="true"]') ??
            aside?.querySelector<HTMLElement>('.directory-choice,select,input');
          target?.focus({ preventScroll: true });
        });
      }}
    >
      <JieyuIcon name="ArrowLeft" />
      <span>{t(locale, 'app.directory.backToDirectory')}</span>
    </PanelButton>
  );
}

export function DirectoryPicker({
  editing,
  id,
  selectNode,
  options,
}: {
  editing: string;
  id: string;
  selectNode: (id: string) => void;
  options: { id: string; path: string }[];
}) {
  const locale = useLocale();
  return (
    <div className="directory-narrow" hidden={!!editing}>
      <select
        className="select-caret"
        aria-label={t(locale, 'app.directory.select')}
        value={id}
        disabled={!!editing}
        onChange={(e) => selectNode(e.target.value)}
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.path}
          </option>
        ))}
      </select>
    </div>
  );
}
