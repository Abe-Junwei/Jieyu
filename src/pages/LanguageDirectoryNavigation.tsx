import { MotionRows } from '../components/ui/MotionRows';
import { useState, type RefObject } from 'react';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { t, tf, useLocale } from '../i18n';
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
  directoryRef,
  layout,
}: {
  tab: 'languages' | 'orthographies' | 'usage' | 'distribution';
  options: { id: string; parent: string | null; label: string; path: string; parts: string[] }[];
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
  const languageTab = tab === 'languages';
  const schemesTab = tab === 'orthographies';
  return (
    <aside ref={directoryRef} data-tab={tab}>
      <MotionRows
        root={directoryRef}
        selector=".directory-tree-row"
        animateExit={false}
        scope={JSON.stringify([tab, query])}
        order={JSON.stringify(visible.map((item) => item.id))}
      />
      {(layout || languageTab || schemesTab) && (
        <header>
          <h2>{t(locale, layout ? 'app.metadata.projectLanguages' : 'app.info.catalog')}</h2>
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
                    target = visible[visible.indexOf(o) + (event.key === 'ArrowDown' ? 1 : -1)]?.id;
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
                    {memberRoles.map((k) => t(locale, `app.workspace.${k}Languages`)).join(' · ')}
                  </small>
                )}
              </PanelButton>
              {languageTab && !layout && (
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

export function SchemeCatalog({ context, parts }: { context: DirectoryContext; parts: string[] }) {
  const locale = useLocale();
  const { model, language, edit } = context;
  const schemes = model.schemes?.filter((s) => s.languageId === language.id);
  return (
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
        <PanelButton
          variant="ghost"
          data-create-scheme
          disabled={model.recordOpen}
          onClick={() => edit('new')}
        >
          {t(locale, 'app.directory.newScheme')}
        </PanelButton>
      </header>
      {!schemes.length && (
        <p className="language-binding-hint">{t(locale, 'app.directory.schemeEmpty')}</p>
      )}
    </div>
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
