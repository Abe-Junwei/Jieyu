import { useLayoutEffect, useRef } from 'react';
import { PanelButton } from '../components/ui/PanelButton';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, tf, useLocale } from '../i18n';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { OverviewManuscript } from '../app/desktopProjectReadPageAccess';
import type { useDesktopDashboardController } from './useDesktopDashboardController';
import { DesktopDashboardContent } from './DesktopDashboardContent';

export function DesktopDashboardManuscripts({
  model,
  host,
  sessionId,
  onInfo,
  onCreate,
}: {
  model: ReturnType<typeof useDesktopDashboardController>;
  host: DesktopReadHost;
  sessionId: string;
  onInfo: (item: OverviewManuscript) => void;
  onCreate: () => void;
}) {
  const locale = useLocale();
  const data = model.overview.data;
  const search = useRef<HTMLInputElement>(null);
  const collection = useRef<HTMLDivElement>(null);
  const anchor = useRef<string | null>(null);
  useLayoutEffect(() => {
    const container = collection.current;
    if (!container || !anchor.current) return;
    const item = Array.from(container.querySelectorAll<HTMLElement>('[data-manuscript-id]')).find(
      (element) => element.dataset.manuscriptId === anchor.current,
    );
    if (item)
      container.scrollTop +=
        item.getBoundingClientRect().top - container.getBoundingClientRect().top;
    anchor.current = null;
  }, [model.view]);
  return (
    <>
      <div className="dashboard-toolbar">
        <div className="dashboard-search">
          <JieyuIcon name="Search" />
          <input
            ref={search}
            aria-label={t(locale, 'app.workspace.search')}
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
        <div
          className="dashboard-view-switch"
          role="group"
          aria-label={t(locale, 'app.workspace.manuscripts')}
        >
          {(['cards', 'list'] as const).map((view) => (
            <button
              key={view}
              aria-pressed={model.view === view}
              onClick={() => {
                if (view === model.view) return;
                const container = collection.current;
                anchor.current = container
                  ? (Array.from(
                      container.querySelectorAll<HTMLElement>('[data-manuscript-id]'),
                    ).find(
                      (item) =>
                        item.getBoundingClientRect().bottom > container.getBoundingClientRect().top,
                    )?.dataset.manuscriptId ?? null)
                  : null;
                model.chooseView(view);
              }}
            >
              <JieyuIcon name={view === 'cards' ? 'LayoutGrid' : 'List'} />
              {t(locale, `app.workspace.${view}`)}
            </button>
          ))}
        </div>
        <PanelButton variant="primary" disabled={!data} onClick={() => onCreate()}>
          {t(locale, 'app.workspace.new')}
        </PanelButton>
      </div>
      <div
        ref={collection}
        className="dashboard-collection"
        id="dashboard-manuscripts"
        role="tabpanel"
        aria-labelledby="dashboard-manuscripts-tab"
      >
        {model.overview.isFetching && (
          <p role="status" className="dashboard-state">
            {t(locale, 'app.workspace.loading')}
          </p>
        )}
        {model.overview.isError && (
          <div role="alert" className="dashboard-state">
            <p>{t(locale, 'app.workspace.loadFailed')}</p>
            <PanelButton onClick={() => void model.overview.refetch()}>
              {t(locale, 'app.dashboard.retry')}
            </PanelButton>
          </div>
        )}
        {data && (
          <>
            <p className="dashboard-result-count">
              {model.input
                ? tf(locale, 'app.workspace.matches', {
                    matches: model.items.length,
                    count: data.manuscripts.length,
                  })
                : t(locale, 'app.workspace.createdOrder')}
            </p>
            {model.items.length === 0 && (
              <p className="dashboard-state">
                {t(
                  locale,
                  data.manuscripts.length === 0 ? 'app.workspace.empty' : 'app.workspace.noResults',
                )}
              </p>
            )}
            <DesktopDashboardContent
              {...{ host, sessionId }}
              items={model.items}
              view={model.view}
              onOpen={(item) => void model.open(item)}
              onInfo={onInfo}
            />
          </>
        )}
      </div>
    </>
  );
}
