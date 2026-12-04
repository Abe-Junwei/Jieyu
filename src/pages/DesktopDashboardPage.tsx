import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useRegisterAppSidePane } from '../contexts/AppSidePaneContext';
import { PanelButton } from '../components/ui/PanelButton';
import { DesktopMetadataDialog } from './DesktopMetadataDialog';
import { DesktopManuscriptCreationDialog } from './DesktopManuscriptCreationDialog';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { IconTipTrigger } from '../components/ui/IconTip';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { OverviewManuscript } from '../app/desktopProjectReadPageAccess';
import { t, tf, useLocale } from '../i18n';
import { useDesktopDashboardController } from './useDesktopDashboardController';
import { DesktopDashboardProjects } from './DesktopDashboardProjects';
import { DesktopDashboardContent } from './DesktopDashboardContent';
import { dashboardTitle } from './desktopDashboardDisplay';
import '../styles/pages/desktop-dashboard.css';

export function DesktopDashboardPage({
  host,
  sessionId,
  onOpened,
  onCreate,
}: {
  host: DesktopReadHost;
  sessionId: string;
  onOpened: (id: string) => void;
  onCreate: () => void;
}) {
  const locale = useLocale();
  const model = useDesktopDashboardController(host, sessionId);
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
  const [info, setInfo] = useState<'project' | OverviewManuscript | null>(null);
  const [creating, setCreating] = useState(false);
  const title = data
    ? dashboardTitle(data.project.title, locale)
    : t(locale, 'app.workspace.projects');
  useRegisterAppSidePane({
    title: t(locale, 'app.workspace.projects'),
    subtitle: '',
    content: (
      <DesktopDashboardProjects
        host={host}
        projectId={data?.project.id ?? ''}
        title={title}
        onOpened={onOpened}
        onCreate={onCreate}
        onRefresh={() => void model.overview.refetch()}
        onInfo={() => setInfo('project')}
        onRecycle={model.openRecycle}
      />
    ),
  });
  const summary = data?.progress;
  const progress = !summary?.counts
    ? t(locale, 'app.workspace.unmeasured')
    : summary.state === 'partial'
      ? tf(locale, 'app.workspace.partial', {
          measured: summary.measuredManuscripts,
          count: summary.totalManuscripts,
          filled: summary.counts.filled,
          total: summary.counts.total,
        })
      : summary.counts.total === 0
        ? t(locale, 'app.workspace.noUnits')
        : tf(locale, 'app.workspace.progress', {
            percent: summary.counts.percent ?? 0,
            filled: summary.counts.filled,
            total: summary.counts.total,
          });
  return (
    <section className="desktop-dashboard" aria-busy={model.overview.isFetching}>
      <header className="dashboard-header">
        <div className="dashboard-title-line">
          <h1>{title}</h1>
          <IconTipTrigger label={t(locale, 'app.workspace.details')}>
            <button
              className="icon-btn"
              disabled={!data}
              aria-label={t(locale, 'app.workspace.details')}
              onClick={() => setInfo('project')}
            >
              <JieyuIcon name="SquarePen" />
            </button>
          </IconTipTrigger>
        </div>
        {data && (
          <>
            <p className="dashboard-language-summary">
              {t(locale, 'app.workspace.objectLanguages')}：
              {data.project.languages?.object
                .map((entry) => dashboardTitle(entry.name, locale))
                .join('、') || t(locale, 'app.workspace.languageUnknown')}
              {'　'}
              {t(locale, 'app.workspace.workingLanguages')}：
              {data.project.languages?.working
                .map((entry) => dashboardTitle(entry.name, locale))
                .join('、') || t(locale, 'app.workspace.languageUnknown')}
            </p>
            <p className="dashboard-summary">
              {tf(locale, 'app.workspace.summary', {
                manuscripts: data.manuscripts.length,
                recordings: data.recordings.count,
              })}{' '}
              ·{' '}
              {tf(locale, 'app.workspace.duration', {
                minutes: Math.floor(data.recordings.knownDurationSeconds / 60),
              })}
              {data.recordings.unknownDurations > 0 && (
                <> · {t(locale, 'app.workspace.durationUnknown')}</>
              )}
              {data.recordings.missing + data.recordings.unavailable > 0 && (
                <>
                  {' '}
                  ·{' '}
                  {tf(locale, 'app.workspace.missingCount', {
                    count: data.recordings.missing + data.recordings.unavailable,
                  })}
                </>
              )}
            </p>
            <p className="dashboard-summary">{progress}</p>
          </>
        )}
      </header>
      <div
        className="dashboard-tabs"
        role="tablist"
        aria-label={t(locale, 'app.workspace.projects')}
      >
        <button
          id="dashboard-manuscripts-tab"
          role="tab"
          aria-selected="true"
          aria-controls="dashboard-manuscripts"
        >
          <span>{t(locale, 'app.workspace.manuscripts')}</span>
        </button>
        <button
          role="tab"
          aria-selected="false"
          disabled
          title={t(locale, 'app.workspace.notAvailable')}
        >
          <span>{t(locale, 'app.workspace.assets')}</span>
        </button>
      </div>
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
        <PanelButton variant="primary" disabled={!data} onClick={() => setCreating(true)}>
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
              onInfo={setInfo}
            />
          </>
        )}
      </div>
      <footer className="dashboard-footer">
        <Link to="/desktop-project?manage=1">{t(locale, 'app.workspace.tools')}</Link>
      </footer>
      {info !== null && data && (
        <DesktopMetadataDialog
          key={info === 'project' ? data.project.id : info.id}
          host={host}
          sessionId={sessionId}
          kind={info === 'project' ? 'project' : 'manuscript'}
          id={info === 'project' ? data.project.id : info.id}
          {...(info === 'project' ? {} : { manuscript: info })}
          onClose={() => setInfo(null)}
        />
      )}
      {creating && data && (
        <DesktopManuscriptCreationDialog
          host={host}
          sessionId={sessionId}
          projectId={data.project.id}
          onClose={() => setCreating(false)}
          onCreated={(id, layerId) => {
            setCreating(false);
            void model.openCreated(id, layerId);
          }}
        />
      )}
    </section>
  );
}
