import { DesktopAssetTargetRoute } from './DesktopAssetTargetRoute';
import { DesktopObjectAssets } from './DesktopObjectAssets';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useRegisterAppSidePane } from '../contexts/AppSidePaneContext';
import { DesktopCreationHistoryEntry } from '../components/desktop/DesktopCreationHistoryEntry';
import { DesktopMetadataDialog } from './DesktopMetadataDialog';
import { DesktopManuscriptCreationDialog } from './DesktopManuscriptCreationDialog';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { IconTipTrigger } from '../components/ui/IconTip';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { OverviewManuscript } from '../app/desktopProjectReadPageAccess';
import { t, tf, useLocale } from '../i18n';
import { useDesktopDashboardController } from './useDesktopDashboardController';
import { DesktopDashboardProjects } from './DesktopDashboardProjects';
import { DesktopDashboardManuscripts } from './DesktopDashboardManuscripts';
import { DesktopProjectAssets } from './DesktopProjectAssets';
import { featureFlags } from '../ai/config/featureFlags';
import { dashboardProjectProgress, dashboardTitle } from './desktopDashboardDisplay';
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
  const [search] = useSearchParams();
  const [tab, setTab] = useState<'manuscripts' | 'assets'>(
    search.has('assetTarget') && featureFlags.desktopProjectAssetsV1Enabled
      ? 'assets'
      : 'manuscripts',
  );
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
  const progress = dashboardProjectProgress(data?.progress, locale);
  return (
    <section className="desktop-dashboard" aria-busy={model.overview.isFetching}>
      <header className="dashboard-header">
        <div className="dashboard-title-line">
          <h1>{title}</h1>
          {data && (
            <DesktopObjectAssets
              compact
              {...{ host, sessionId }}
              target={{
                target: { kind: 'project', id: data.project.id },
                label: data.project.title,
                context: {},
                available: true,
                manuscriptId: null,
                layerId: null,
                startMs: null,
                endMs: null,
              }}
            />
          )}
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
        {(['manuscripts', 'assets'] as const).map((value) => (
          <button
            key={value}
            id={`dashboard-${value}-tab`}
            role="tab"
            aria-selected={tab === value}
            aria-controls={`dashboard-${value}`}
            tabIndex={tab === value ? 0 : -1}
            disabled={value === 'assets' && !featureFlags.desktopProjectAssetsV1Enabled}
            onClick={() => setTab(value)}
            onKeyDown={(event) => {
              if (
                !featureFlags.desktopProjectAssetsV1Enabled ||
                !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)
              )
                return;
              event.preventDefault();
              const next =
                event.key === 'Home'
                  ? 'manuscripts'
                  : event.key === 'End'
                    ? 'assets'
                    : tab === 'assets'
                      ? 'manuscripts'
                      : 'assets';
              setTab(next);
              document.getElementById(`dashboard-${next}-tab`)?.focus();
            }}
          >
            <span>{t(locale, `app.workspace.${value}`)}</span>
          </button>
        ))}
      </div>
      {tab === 'manuscripts' ? (
        <DesktopDashboardManuscripts
          {...{ model, host, sessionId }}
          onInfo={setInfo}
          onCreate={() => setCreating(true)}
        />
      ) : (
        <DesktopProjectAssets
          {...{ host, sessionId }}
          view={model.view}
          onView={model.chooseView}
        />
      )}
      <footer className="dashboard-footer">
        <Link to="/desktop-project?manage=1">{t(locale, 'app.workspace.tools')}</Link>
        <DesktopCreationHistoryEntry host={host} onOpened={onOpened} />
      </footer>
      {featureFlags.desktopProjectAssetsV1Enabled &&
        search.get('assetTarget') === 'unit' &&
        search.get('assetTargetId') && (
          <DesktopAssetTargetRoute
            {...{ host, sessionId }}
            targetId={search.get('assetTargetId')!}
          />
        )}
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
