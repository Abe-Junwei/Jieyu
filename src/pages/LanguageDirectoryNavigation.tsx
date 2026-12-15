import { MotionRows } from '../components/ui/MotionRows';
import { useState, type RefObject } from 'react';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { t, tf, useLocale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';
import { LanguageDirectoryRowActions } from './LanguageDirectoryRowActions';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import type { DirectoryContext } from './DesktopLanguageDirectory';

export function LanguageDirectoryNavigation({
  tab,
  options,
  selected,
  choose,
  model,
  edit,
  locked,
  unavailable = false,
  schemeId,
  selectScheme,
  openScheme,
  directoryRef,
}: {
  tab: 'languages' | 'orthographies' | 'usage' | 'distribution';
  options: { id: string; parent: string | null; label: string; path: string }[];
  selected: string;
  choose: (key: string) => void;
  model: Pick<DirectoryContext['model'], 'schemes' | 'lists' | 'snapshot'>;
  edit: DirectoryContext['edit'];
  locked: boolean;
  unavailable?: boolean;
  schemeId: string;
  selectScheme: (key: string) => void;
  openScheme: () => void;
  directoryRef: RefObject<HTMLElement | null>;
}) {
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const toggle = (id: string) =>
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const byId = new Map(options.map((item) => [item.id, item]));
  const visible = options.filter((item) => {
    if (tab === 'languages') return !item.parent;
    if (query.trim()) return item.path.toLowerCase().includes(query.trim().toLowerCase());
    const seen = new Set<string>();
    let parent = item.parent;
    while (parent && !seen.has(parent)) {
      if (collapsed.has(parent)) return false;
      seen.add(parent);
      parent = byId.get(parent)?.parent ?? null;
    }
    return true;
  });
  const locale = useLocale();
  const schemes = model.schemes.filter((s) => s.languageId === selected);
  const languageTab = tab === 'languages';
  const schemesTab = tab === 'orthographies';
  return (
    <aside ref={directoryRef} data-tab={tab}>
      <MotionRows
        root={directoryRef}
        selector=".directory-tree-row"
        scope={JSON.stringify([tab, query])}
        order={JSON.stringify(visible.map((item) => item.id))}
      />
      {schemesTab && (
        <FormField label={t(locale, 'app.directory.select')}>
          <select
            className="select-caret"
            value={selected}
            disabled={locked}
            onChange={(e) => choose(e.target.value)}
          >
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
          <PanelButton
            variant="ghost"
            disabled={locked || unavailable}
            data-create-scheme={schemesTab || undefined}
            onClick={() => edit(languageTab ? 'register' : 'new')}
          >
            {t(locale, languageTab ? 'app.directory.add' : 'app.directory.newScheme')}
          </PanelButton>
        </header>
      )}
      {schemesTab ? (
        <>
          <div className="directory-options">
            {!schemes.length && (
              <p className="language-binding-hint">{t(locale, 'app.directory.schemeEmptyList')}</p>
            )}
            {schemes.map((s) => (
              <PanelButton
                key={s.id}
                className="directory-choice"
                disabled={locked}
                aria-current={s.id === schemeId}
                onKeyDown={(event) => {
                  const direction =
                    event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
                  if (!direction) return;
                  event.preventDefault();
                  const buttons =
                    directoryRef.current?.querySelectorAll<HTMLButtonElement>('.directory-choice');
                  buttons?.[schemes.indexOf(s) + direction]?.focus();
                }}
                onClick={() => {
                  selectScheme(s.id);
                  openScheme();
                }}
              >
                <span className="directory-node">
                  {dashboardTitle(s.name, locale)}
                  <small>{s.scriptTag}</small>
                </span>
              </PanelButton>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="directory-options">
            {!languageTab && (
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
              const depth = o.path.split(' / ').length - 1;
              const children = visible.filter((child) => child.parent === o.id);
              const expandable =
                !languageTab && !query.trim() && options.some((child) => child.parent === o.id);
              const expanded = !collapsed.has(o.id);
              const memberRoles = (['object', 'working'] as const).filter((k) =>
                model.lists[k].some((row) => row.language.draftId === o.id),
              );
              return (
                <div
                  className="directory-tree-row"
                  key={o.id}
                  data-depth={Math.min(depth, 5)}
                  data-selected={selected === o.id}
                >
                  {expandable ? (
                    <PanelButton
                      variant="ghost"
                      size="compact"
                      className="directory-tree-toggle"
                      aria-label={tf(
                        locale,
                        expanded ? 'app.directory.collapse' : 'app.directory.expand',
                        { name: o.label },
                      )}
                      aria-expanded={expanded}
                      disabled={locked}
                      onClick={() => toggle(o.id)}
                    >
                      <JieyuIcon name="ChevronRight" />
                    </PanelButton>
                  ) : (
                    !languageTab && <span className="directory-tree-toggle" aria-hidden="true" />
                  )}
                  <PanelButton
                    className="directory-choice"
                    data-node={o.id}
                    onKeyDown={(event) => {
                      let target: string | undefined;
                      if (event.key === 'ArrowRight' && expandable) {
                        if (!expanded) toggle(o.id);
                        else target = children[0]?.id;
                      } else if (event.key === 'ArrowLeft') {
                        if (expandable && expanded) toggle(o.id);
                        else target = o.parent ?? undefined;
                      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                        target =
                          visible[visible.indexOf(o) + (event.key === 'ArrowDown' ? 1 : -1)]?.id;
                      } else return;
                      event.preventDefault();
                      if (target)
                        directoryRef.current
                          ?.querySelector<HTMLElement>(`[data-node="${CSS.escape(target)}"]`)
                          ?.focus();
                    }}
                    aria-current={selected === o.id}
                    disabled={locked}
                    title={o.path}
                    onClick={() => choose(o.id)}
                  >
                    <span className="directory-node">{o.label}</span>
                    {languageTab && (
                      <small>
                        {memberRoles
                          .map((k) => t(locale, `app.workspace.${k}Languages`))
                          .join(' · ')}
                      </small>
                    )}
                  </PanelButton>
                  {languageTab && (
                    <LanguageDirectoryRowActions
                      name={o.label}
                      disabled={locked || unavailable}
                      onAction={() => edit('delete/' + o.id)}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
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
      className="directory-narrow directory-return"
      variant="ghost"
      onClick={() => {
        back();
        requestAnimationFrame(() => {
          const aside = directoryRef.current;
          aside?.closest('.project-info-scroll')?.scrollTo({ top: scroll.current });
          const target =
            aside?.querySelector<HTMLElement>('.directory-choice[aria-current="true"]') ??
            aside?.querySelector<HTMLElement>('select,input');
          target?.focus({ preventScroll: true });
        });
      }}
    >
      {t(locale, 'app.directory.backToDirectory')}
    </PanelButton>
  );
}
