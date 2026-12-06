import type { OverviewManuscript } from '../app/desktopProjectReadPageAccess';
import type { ProjectOverview, OverviewProgress } from '../app/desktopProjectReadPageAccess';
import { t, tf, type Locale } from '../i18n';
import { sortDashboardItems, type DashboardSort } from './dashboardSortOrder';

export function dashboardTitle(title: Record<string, string>, locale: string): string {
  return title[locale] ?? title.und ?? Object.values(title)[0] ?? '';
}
export function dashboardSearch(items: OverviewManuscript[], query: string): OverviewManuscript[] {
  const key = query.trim().normalize('NFKC').toLocaleLowerCase();
  return items.filter((item) =>
    Object.values(item.title).some((title) =>
      title.normalize('NFKC').toLocaleLowerCase().includes(key),
    ),
  );
}
export function sortDashboardManuscripts<
  Manuscript extends Pick<OverviewManuscript, 'id' | 'title' | 'createdAt' | 'lastActivityAt'>,
>(items: readonly Manuscript[], sort: DashboardSort, locale: Locale): Manuscript[] {
  return sortDashboardItems(
    items,
    sort,
    locale,
    (item, field) => {
      if (field === 'name') return dashboardTitle(item.title, locale);
      return field === 'created' ? item.createdAt : (item.lastActivityAt ?? item.createdAt);
    },
    (item) => item.id,
  );
}
export function dashboardProgress(
  progress: OverviewProgress,
  locale: Locale,
  compact = false,
): string {
  if (progress.state === 'unknown') return t(locale, 'app.workspace.progressUnknown');
  if (progress.total === 0) return t(locale, 'app.workspace.noUnits');
  return tf(locale, compact ? 'app.workspace.progressCompact' : 'app.workspace.progress', {
    percent: progress.percent ?? 0,
    filled: progress.filled,
    total: progress.total,
  });
}
export function dashboardKind(item: OverviewManuscript, locale: Locale): string {
  return t(
    locale,
    item.kind === 'text'
      ? 'app.workspace.textType'
      : item.kind === 'recording-transcription'
        ? 'app.workspace.recordingType'
        : 'app.workspace.unknownType',
  );
}
export function dashboardRecording(item: OverviewManuscript, locale: Locale): string {
  if (!item.recording)
    return t(locale, item.kind === 'text' ? 'app.workspace.noRecording' : 'app.workspace.unknown');
  const name = item.recording.filename ?? '';
  const state = item.recording.availability;
  return state === 'available'
    ? name
    : `${name} · ${t(locale, state === 'missing' ? 'app.workspace.missingRecording' : 'app.workspace.recordingUnavailable')}`;
}

export function dashboardProjectProgress(
  summary: ProjectOverview['progress'] | undefined,
  locale: Locale,
): string {
  return !summary?.counts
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
}

/** Expand the path suffix only when another visible locator would look identical. */
export function projectPathLabel(location: string, locations: readonly string[] = []): string {
  const parts = (value: string) => value.split(/[\\/]+/).filter(Boolean);
  const segments = parts(location);
  for (let size = 2; size <= segments.length; size++) {
    const label = segments.slice(-size).join(' / ');
    if (
      !locations.some(
        (other) => other !== location && parts(other).slice(-size).join(' / ') === label,
      )
    )
      return label;
  }
  return location;
}
