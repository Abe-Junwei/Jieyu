import { DesktopTabs } from '../components/ui/DesktopTabs';
import { DesktopPageHeader } from '../components/ui/DesktopPageHeader';
import { DesktopManuscriptAttachments } from './DesktopManuscriptAttachments';
import { ProjectHistoryContext } from './ProjectHistorySession';
import { useContext, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DesktopTranscriptInfo } from './DesktopTranscriptInfo';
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
import { shownLanguageNames } from './shownLanguageNames';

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
  const history = useContext(ProjectHistoryContext);
  const model = useDesktopDashboardController(host, sessionId);
  const data = model.overview.data;
  const [search, setSearch] = useSearchParams();
  const [tab, setTab] = useState<'manuscripts' | 'assets'>('manuscripts');
  const [info, setInfo] = useState<OverviewManuscript | null>(null);
  const [creating, setCreating] = useState(false);
  const [initialAsset, setInitialAsset] = useState<AssetCatalogItem | undefined>();
  const title = data
    ? dashboardTitle(data.project.title, locale)
    : t(locale, 'app.workspace.projects');
  const progress = dashboardProjectProgress(data?.progress, locale);
  const languageList = new Intl.ListFormat(locale, { style: 'narrow' });
  const createButton = useRef<HTMLButtonElement>(null);

  const tabs = (
    <DesktopTabs
      appearance="segmented"
      prefix="dashboard"
      label={t(locale, 'app.workspace.projects')}
      value={tab}
      onChange={setTab}
      items={(['manuscripts', 'assets'] as const).map((id) => ({
        id,
        label: t(locale, `app.workspace.${id}`),
        disabled: id === 'assets' && !featureFlags.desktopProjectAssetsV1Enabled,
      }))}
    />
  );
  return (
    <section
      className="desktop-dashboard"
      inert={switching}
      aria-busy={switching || model.overview.isFetching}
    >
      <DesktopPageHeader
        className="dashboard-header"
        title={title}
        action={history?.toolbar(!data || switching, data)}
      >
        {data && (
          <>
            <dl className="dashboard-language-summary">
              {(['object', 'working'] as const).map((role) => {
                const entries = data.project.languages?.[role] ?? [];
                const shown = shownLanguageNames(
                  data.languageDirectory,
                  entries.map((entry) => entry.languageId),
                  locale,
                );
                return (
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
                        entries.map(
                          (entry) =>
                            shown.get(entry.languageId) ?? dashboardTitle(entry.name, locale),
                        ),
                      ) || t(locale, 'app.workspace.languageUnknown')}
                    </dd>
                  </div>
                );
              })}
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
      </DesktopPageHeader>
      <div className="dashboard-collection-nav">{tabs}</div>
      {tab === 'manuscripts' ? (
        <DesktopDashboardManuscripts
          switching={switching}
          {...{ model, host, sessionId, createButton }}
          onInfo={setInfo}
          onCreate={() => {
            setInitialAsset(undefined);
            setCreating(true);
          }}
        />
      ) : (
        <DesktopProjectAssets
          switching={switching}
          {...{ host, sessionId }}
          view={model.view}
          onView={model.chooseView}
          sort={model.sorts.assets}
          onSort={(sort) => model.chooseSort('assets', sort)}
          onCreate={(item) => {
            setInitialAsset(item);
            setCreating(true);
          }}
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
        <DesktopTranscriptInfo
          key={sessionId + '/' + info.id}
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
          onCreated={(id) => {
            setCreating(false);
            // The trigger disappears when the new transcript replaces the dashboard.
            createButton.current?.closest('main')?.focus({ preventScroll: true });
            void model.openCreated(id);
          }}
        />
      )}
    </section>
  );
}
