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

export function DesktopDashboardSearch({ label, model }: { label: string; model: SearchModel }) {
  const locale = useLocale();
  const search = useRef<HTMLInputElement>(null);
  return (
    <div className="dashboard-search">
      <JieyuIcon name="Search" />
      <input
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
        <button
          type="button"
          className="icon-btn"
          aria-label={t(locale, 'app.workspace.clear')}
          onClick={() => {
            model.clearSearch();
            search.current?.focus();
          }}
        >
          <JieyuIcon name="X" />
        </button>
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
  collection: RefObject<HTMLDivElement | null>;
  label: string;
  view: ProjectContentView;
  onView: (view: ProjectContentView) => void;
}) {
  const locale = useLocale();
  const anchor = useRef<string | null>(null);
  useLayoutEffect(() => {
    const container = collection.current;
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
        <button
          type="button"
          key={next}
          aria-pressed={view === next}
          onClick={() => {
            if (next === view) return;
            const container = collection.current;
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
        </button>
      ))}
    </div>
  );
}
