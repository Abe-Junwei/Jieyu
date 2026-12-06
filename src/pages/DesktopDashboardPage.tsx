import { DesktopAssetTargetRoute } from './DesktopAssetTargetRoute';
import { DesktopObjectAssets } from './DesktopObjectAssets';
import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DesktopMetadataDialog } from './DesktopMetadataDialog';
import { DesktopManuscriptCreationDialog } from './DesktopManuscriptCreationDialog';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { OverviewManuscript } from '../app/desktopProjectReadPageAccess';
import { t, tf, useLocale } from '../i18n';
import { useDesktopDashboardController } from './useDesktopDashboardController';
import { DesktopDashboardManuscripts } from './DesktopDashboardManuscripts';
import { DesktopProjectAssets } from './DesktopProjectAssets';
import { featureFlags } from '../ai/config/featureFlags';
import { dashboardProjectProgress, dashboardTitle } from './desktopDashboardDisplay';
import '../styles/pages/desktop-dashboard.css';

export function DesktopDashboardPage({
  host,
  sessionId,
  switching = false,
}: {
  host: DesktopReadHost;
  sessionId: string;
  switching?: boolean;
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
  const [info, setInfo] = useState<OverviewManuscript | null>(null);
  const [creating, setCreating] = useState(false);
  const title = data
    ? dashboardTitle(data.project.title, locale)
    : t(locale, 'app.workspace.projects');
  const progress = dashboardProjectProgress(data?.progress, locale);
  const createButton = useRef<HTMLButtonElement>(null);
  const chooseTab = (next: typeof tab) => {
    setTab(next);
    requestAnimationFrame(() => document.getElementById(`dashboard-${next}-tab`)?.focus());
  };

  const tabs = (
    <div className="dashboard-tabs" role="tablist" aria-label={t(locale, 'app.workspace.projects')}>
      {(['manuscripts', 'assets'] as const).map((value) => (
        <button
          key={value}
          id={`dashboard-${value}-tab`}
          role="tab"
          aria-selected={tab === value}
          aria-controls={`dashboard-${value}`}
          tabIndex={tab === value ? 0 : -1}
          disabled={value === 'assets' && !featureFlags.desktopProjectAssetsV1Enabled}
          onClick={() => chooseTab(value)}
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
            chooseTab(next);
          }}
        >
          <span>{t(locale, `app.workspace.${value}`)}</span>
        </button>
      ))}
    </div>
  );
  return (
    <section
      className="desktop-dashboard"
      inert={switching}
      aria-busy={switching || model.overview.isFetching}
    >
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
      {tab === 'manuscripts' ? (
        <>
          <div className="dashboard-collection-nav">{tabs}</div>
          <DesktopDashboardManuscripts
            {...{ model, host, sessionId, createButton }}
            onInfo={setInfo}
            onCreate={() => setCreating(true)}
          />
        </>
      ) : (
        <DesktopProjectAssets
          {...{ host, sessionId }}
          view={model.view}
          onView={model.chooseView}
          sort={model.sorts.assets}
          onSort={(sort) => model.chooseSort('assets', sort)}
          tabs={tabs}
        />
      )}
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
          key={info.id}
          host={host}
          sessionId={sessionId}
          kind="manuscript"
          id={info.id}
          manuscript={info}
          onClose={() => setInfo(null)}
        />
      )}
      {creating && data && (
        <DesktopManuscriptCreationDialog
          host={host}
          sessionId={sessionId}
          projectId={data.project.id}
          onClose={() => {
            setCreating(false);
            requestAnimationFrame(() => createButton.current?.focus());
          }}
          onCreated={(id, layerId) => {
            setCreating(false);
            void model.openCreated(id, layerId);
          }}
        />
      )}
    </section>
  );
}
