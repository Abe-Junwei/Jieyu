import { DesktopManuscriptAttachments } from './DesktopManuscriptAttachments';
import { DesktopAssetTargetRoute } from './DesktopAssetTargetRoute';
import { DesktopObjectAssets } from './DesktopObjectAssets';
import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DesktopMetadataDialog } from './DesktopMetadataDialog';
import { DesktopManuscriptCreationDialog } from './DesktopManuscriptCreationDialog';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { OverviewManuscript, AssetCatalogItem } from '../app/desktopProjectReadPageAccess';
import { t, tf, useLocale } from '../i18n';
import { useDesktopDashboardController } from './useDesktopDashboardController';
import { DesktopDashboardManuscripts } from './DesktopDashboardManuscripts';
import { DesktopProjectAssets } from './DesktopProjectAssets';
import { featureFlags } from '../ai/config/featureFlags';
import {
  dashboardProjectProgress,
  dashboardRecordingDuration,
  dashboardTitle,
} from './desktopDashboardDisplay';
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
  const [search, setSearch] = useSearchParams();
  const [tab, setTab] = useState<'manuscripts' | 'assets'>(
    search.has('assetTarget') && featureFlags.desktopProjectAssetsV1Enabled
      ? 'assets'
      : 'manuscripts',
  );
  const [info, setInfo] = useState<OverviewManuscript | null>(null);
  const [creating, setCreating] = useState(false);
  const [initialAsset, setInitialAsset] = useState<AssetCatalogItem | undefined>();
  const title = data
    ? dashboardTitle(data.project.title, locale)
    : t(locale, 'app.workspace.projects');
  const progress = dashboardProjectProgress(data?.progress, locale);
  const languageList = new Intl.ListFormat(locale, { style: 'narrow' });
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
            <dl className="dashboard-language-summary">
              {(['object', 'working'] as const).map((role) => (
                <div key={role}>
                  <dt>
                    {t(
                      locale,
                      role === 'object'
                        ? 'app.workspace.objectLanguages'
                        : 'app.workspace.workingLanguages',
                    )}
                  </dt>
                  <dd>
                    {languageList.format(
                      data.project.languages?.[role].map((entry) =>
                        dashboardTitle(entry.name, locale),
                      ) ?? [],
                    ) || t(locale, 'app.workspace.languageUnknown')}
                  </dd>
                </div>
              ))}
            </dl>
            <div className="dashboard-summary">
              <p>
                {[
                  tf(locale, 'app.workspace.summary', {
                    manuscripts: data.manuscripts.length,
                    recordings: data.recordings.count,
                  }),
                  ...dashboardRecordingDuration(data.recordings, locale),
                ].join(' · ')}
              </p>
              <p className="dashboard-summary-progress">{progress}</p>
            </div>
          </>
        )}
      </header>
      {tab === 'manuscripts' ? (
        <>
          <div className="dashboard-collection-nav">{tabs}</div>
          <DesktopDashboardManuscripts
            {...{ model, host, sessionId, createButton }}
            onInfo={setInfo}
            onCreate={() => {
              setInitialAsset(undefined);
              setCreating(true);
            }}
          />
        </>
      ) : (
        <DesktopProjectAssets
          {...{ host, sessionId }}
          view={model.view}
          onView={model.chooseView}
          sort={model.sorts.assets}
          onSort={(sort) => model.chooseSort('assets', sort)}
          onCreate={(item) => {
            setInitialAsset(item);
            setCreating(true);
          }}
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
      {featureFlags.desktopProjectAssetsV1Enabled && search.get('attachments') && (
        <DesktopManuscriptAttachments
          key={`${sessionId}/${search.get('attachments')}`}
          {...{ host, sessionId }}
          manuscriptId={search.get('attachments')!}
          {...(search.get('attachmentAsset')
            ? { focusAssetId: search.get('attachmentAsset')! }
            : {})}
          onClose={() => {
            const id = search.get('attachments')!;
            const next = new URLSearchParams(search);
            next.delete('attachments');
            next.delete('attachmentAsset');
            setSearch(next, { replace: true });
            requestAnimationFrame(() =>
              document
                .querySelector<HTMLElement>(
                  `[data-manuscript-id="${CSS.escape(id)}"] .dashboard-entry-menu`,
                )
                ?.focus(),
            );
          }}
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
          {...(initialAsset ? { initialAsset } : {})}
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
