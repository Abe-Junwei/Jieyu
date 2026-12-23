import { matchesLanguage } from '../desktop/languagePaths';
import { MotionRows } from '../components/ui/MotionRows';
import { useLayoutEffect, useState, type RefObject } from 'react';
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
  const [collapsed, setCollapsed] = useState<Set<string>>(
    () => layout?.collapsed.get(tab) ?? new Set(),
  );
  const toggle = (id: string) =>
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (!next.delete(id)) next.add(id);
      layout?.collapsed.set(tab, next);
      return next;
    });
  const byId = new Map(options.map((item) => [item.id, item]));
  const latestDraft = staged.at(-1);
  const owner = latestDraft && byId.get(latestDraft)?.parent;
  const ancestor = owner && byId.get(owner)?.parent;
  useLayoutEffect(() => {
    if (!latestDraft) return;
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (owner) next.delete(owner);
      if (ancestor) next.delete(ancestor);
      return next.size === previous.size ? previous : next;
    });
  }, [latestDraft, owner, ancestor]);
  const visible = options.filter((item) => {
    if (tab === 'languages' && !layout) return !item.parent;
    if (query.trim()) return matchesLanguage(query, [item.path, ...(item.terms ?? [])]);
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
          const depth = o.parts.length - 1;
          const children = visible.filter((child) => child.parent === o.id);
          const expandable =
            (layout || !languageTab) &&
            !query.trim() &&
            options.some((child) => child.parent === o.id);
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
                    { name: o.path },
                  )}
                  aria-expanded={expanded}
                  disabled={locked}
                  onClick={() => toggle(o.id)}
                >
                  <JieyuIcon name="ChevronRight" />
                </PanelButton>
              ) : (
                (layout || !languageTab) && (
                  <span className="directory-tree-toggle" aria-hidden="true" />
                )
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
                    target = visible[visible.indexOf(o) + (event.key === 'ArrowDown' ? 1 : -1)]?.id;
                  } else return;
                  event.preventDefault();
                  if (target)
                    directoryRef.current
                      ?.querySelector<HTMLElement>(`[data-node="${CSS.escape(target)}"]`)
                      ?.focus();
                }}
                aria-current={selected === o.id}
                disabled={locked || staged.includes(o.id)}
                aria-label={o.parent && !query.trim() ? o.path : undefined}
                title={o.path}
                onClick={() => choose(o.id)}
              >
                <span className="directory-node">{query.trim() ? o.path : o.label}</span>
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
              {languageTab && !layout && !o.parent && (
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
