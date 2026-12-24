import { useEffect, useState, type ReactNode } from 'react';
import { createDesktopClient, type ProjectOverview } from '../app/desktopProjectReadPageAccess';
import { PanelButton } from '../components/ui/PanelButton';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, tf, useLocale } from '../i18n';
import { CreationStamp } from './desktopMetadataSections';
import { shownLanguageNames } from './shownLanguageNames';
import {
  dashboardProjectProgress,
  dashboardRecordingDuration,
  dashboardTitle,
} from './desktopDashboardDisplay';
import { ProjectColumns } from './ProjectColumns';

export function ContentRows({
  data,
  includeSummary = true,
}: {
  data: ProjectOverview;
  includeSummary?: boolean;
}) {
  const locale = useLocale();
  const counts = data.contentCounts;
  const names = (role: 'object' | 'working') => {
    const entries = data.project.languages?.[role] ?? [];
    const shown = shownLanguageNames(
      data.languageDirectory,
      entries.map((entry) => entry.languageId),
      locale,
    );
    return (
      new Intl.ListFormat(locale, { style: 'narrow' }).format(
        entries.map((entry) => shown.get(entry.languageId) ?? dashboardTitle(entry.name, locale)),
      ) || t(locale, 'app.workspace.languageUnknown')
    );
  };
  const { manuscripts, progress } = data;
  const recordings = manuscripts.filter((m) => m.kind === 'recording-transcription').length;
  const texts = manuscripts.filter((m) => m.kind === 'text').length;
  const unknown = manuscripts.length - recordings - texts;
  const assets =
    counts &&
    (['audio', 'image', 'document', 'other'] as const)
      .filter((kind) => counts[kind])
      .map((kind) =>
        tf(locale, 'app.info.assetCount', {
          kind: t(locale, `app.assets.${kind}`),
          count: counts[kind],
        }),
      );
  const groups = [
    [
      [t(locale, 'app.workspace.objectLanguages'), names('object')],
      [t(locale, 'app.workspace.workingLanguages'), names('working')],
      [
        t(locale, 'app.directory.orthographies'),
        counts ? tf(locale, 'app.info.schemes', { count: counts.schemes }) : '—',
      ],
      [
        t(locale, 'app.directory.distribution'),
        counts ? tf(locale, 'app.info.places', { count: counts.places }) : '—',
      ],
    ],
    [
      [
        t(locale, 'app.info.manuscripts'),
        tf(locale, 'app.info.kinds', { recordings, texts }) +
          (unknown ? ' · ' + tf(locale, 'app.info.unknown', { count: unknown }) : ''),
      ],
      [
        t(locale, 'app.info.segments'),
        progress.state === 'complete' && progress.counts
          ? tf(locale, 'app.info.filled', {
              total: progress.counts.total,
              filled: progress.counts.filled,
            })
          : dashboardProjectProgress(progress, locale),
      ],
      [t(locale, 'app.workspace.assets'), assets ? assets.join(' · ') || '0' : '—'],
      [
        t(locale, 'app.info.duration'),
        dashboardRecordingDuration(data.recordings, locale).join(' · ') || '—',
      ],
    ],
  ];
  return (
    <div className="project-summary-rows">
      {groups.slice(includeSummary ? 0 : 1).map((group) => (
        <dl key={group[0]?.[0]}>
          {group.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ))}
    </div>
  );
}

export function ProjectBasicInfo({
  host,
  sessionId,
  active,
  children,
}: {
  host: DesktopReadHost;
  sessionId: string;
  active: boolean;
  children: ReactNode;
}) {
  const locale = useLocale();
  const [width, setWidth] = useState(448);
  const [data, setData] = useState<ProjectOverview | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!active) return;
    let current = true;
    setFailed(false);
    setData(null);
    void createDesktopClient({ desktopCall: host.desktopCall })
      .getProjectOverview(sessionId)
      .then((result) => {
        if (current) setData(result);
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [active, host.desktopCall, sessionId, retry]);
  return (
    <ProjectColumns basic width={width} setWidth={setWidth}>
      <div className="project-settings">
        <h2>{t(locale, 'app.info.settings')}</h2>
        {children}
        {data && <CreationStamp value={data.project.createdAt} locale={locale} />}
      </div>
      <section className="project-summary">
        <h2>{t(locale, 'app.info.contents')}</h2>
        {failed ? (
          <div role="alert">
            {t(locale, 'app.workspace.firstLoadFailed')}{' '}
            <PanelButton variant="subtle" icon="RotateCcw" onClick={() => setRetry((i) => i + 1)}>
              {t(locale, 'app.directory.retry')}
            </PanelButton>
          </div>
        ) : data ? (
          <ContentRows data={data} />
        ) : (
          <span role="status">{t(locale, 'app.workspace.loading')}</span>
        )}
      </section>
    </ProjectColumns>
  );
}
