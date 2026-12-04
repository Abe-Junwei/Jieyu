import type { OverviewManuscript } from '../app/desktopProjectReadPageAccess';
import type { OverviewProgress } from '../app/desktopProjectReadPageAccess';
import { t, tf, type Locale } from '../i18n';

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
export function dashboardProgress(progress: OverviewProgress, locale: Locale): string {
  if (progress.state === 'unknown') return t(locale, 'app.workspace.progressUnknown');
  if (progress.total === 0) return t(locale, 'app.workspace.noUnits');
  return tf(locale, 'app.workspace.progress', {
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
