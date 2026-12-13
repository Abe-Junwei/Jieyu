import { PanelButton } from '../components/ui/PanelButton';
import { IconTipButton } from '../components/ui/IconTip';
import type { ReactNode } from 'react';
import { DesktopDashboardSort } from './DesktopDashboardSort';
import type { DashboardSort } from './dashboardSortOrder';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import type { ProjectContentView } from '../desktop/workspaceView';
import { t, useLocale } from '../i18n';

interface SearchModel {
  input: string;
  changeSearch(value: string): void;
  clearSearch(): void;
  startComposition(): void;
  endComposition(value: string): void;
}

function DesktopDashboardSearch({ label, model }: { label: string; model: SearchModel }) {
  const locale = useLocale();
  const search = useRef<HTMLInputElement>(null);
  return (
    <div className="dashboard-search">
      <JieyuIcon name="Search" />
      <input
        className="input"
        ref={search}
        aria-label={label}
        value={model.input}
        onChange={(event) => model.changeSearch(event.target.value)}
        onCompositionStart={model.startComposition}
        onCompositionEnd={(event) => model.endComposition(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            model.clearSearch();
          }
        }}
      />
      {model.input && (
        <IconTipButton
          label={t(locale, 'app.workspace.clear')}
          className="icon-btn"
          onClick={() => {
            model.clearSearch();
            search.current?.focus();
          }}
        >
          <JieyuIcon name="X" />
        </IconTipButton>
      )}
    </div>
  );
}

function entryId(entry: HTMLElement) {
  return entry.dataset.manuscriptId ?? entry.dataset.assetId;
}

export function DesktopDashboardViewSwitch({
  collection,
  label,
  view,
  onView,
}: {
  collection?: RefObject<HTMLDivElement | null>;
  label: string;
  view: ProjectContentView;
  onView: (view: ProjectContentView) => void;
}) {
  const locale = useLocale();
  const anchor = useRef<string | null>(null);
  useLayoutEffect(() => {
    const container = collection?.current;
    const id = anchor.current;
    anchor.current = null;
    if (!container || !id) return;
    const entry = Array.from(container.querySelectorAll<HTMLElement>('.dashboard-entry')).find(
      (item) => entryId(item) === id,
    );
    if (entry)
      container.scrollTop +=
        entry.getBoundingClientRect().top - container.getBoundingClientRect().top;
  }, [collection, view]);
  return (
    <div className="dashboard-view-switch" role="group" aria-label={label}>
      {(['cards', 'list'] as const).map((next) => (
        <PanelButton
          variant="choice"
          key={next}
          aria-pressed={view === next}
          onClick={() => {
            if (next === view) return;
            const container = collection?.current;
            if (container) {
              const top = container.getBoundingClientRect().top;
              const first = Array.from(
                container.querySelectorAll<HTMLElement>('.dashboard-entry'),
              ).find((item) => item.getBoundingClientRect().bottom > top);
              anchor.current = first ? (entryId(first) ?? null) : null;
            }
            onView(next);
          }}
        >
          <JieyuIcon name={next === 'cards' ? 'LayoutGrid' : 'List'} />
          {t(locale, `app.workspace.${next}`)}
        </PanelButton>
      ))}
    </div>
  );
}

export function DesktopDashboardToolbar({
  section,
  model,
  collection,
  view,
  onView,
  sort,
  onSort,
  filter,
  children,
}: {
  section: 'assets' | 'manuscripts';
  model: SearchModel;
  collection: RefObject<HTMLDivElement | null>;
  view: ProjectContentView;
  onView: (view: ProjectContentView) => void;
  sort: DashboardSort;
  onSort: (value: DashboardSort) => void;
  filter?: ReactNode;
  children: ReactNode;
}) {
  const locale = useLocale();
  const assets = section === 'assets';
  return (
    <div className="dashboard-toolbar">
      <DesktopDashboardSearch
        model={model}
        label={t(locale, assets ? 'app.assets.search' : 'app.workspace.search')}
      />
      {children}
      <div className="dashboard-browse-controls">
        {filter}
        <DesktopDashboardSort
          assets={assets}
          sort={sort}
          onSort={(next) => {
            onSort(next);
            if (collection.current) collection.current.scrollTop = 0;
          }}
        />
        <DesktopDashboardViewSwitch
          collection={collection}
          label={t(locale, assets ? 'app.workspace.assets' : 'app.workspace.manuscripts')}
          view={view}
          onView={onView}
        />
      </div>
    </div>
  );
}
