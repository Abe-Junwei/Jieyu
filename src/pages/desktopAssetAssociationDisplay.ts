import { formatMsSpan } from '../utils/timeMs';
import type { AssetTargetView, AssetUseView } from '../app/desktopProjectReadPageAccess';
import { t, type Locale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';
export function assetTargetLabel(view: AssetTargetView, locale: Locale): string {
  const name = dashboardTitle(view.label, locale) || t(locale, 'app.assets.unnamedTarget');
  const context = dashboardTitle(view.context, locale);
  const timing =
    view.startMs === null || view.endMs === null
      ? ''
      : `${formatMsSpan(view.startMs, view.endMs)} s`;
  return [context, name, timing].filter(Boolean).join(' · ');
}

const usageGroups = ['recording', 'attachment', 'segment', 'source', 'lexicon'] as const;
type UsageGroup = (typeof usageGroups)[number];
const groupByOrigin = {
  recording: 'recording',
  source: 'source',
  unitAudio: 'segment',
  unitText: 'segment',
  lexemeSource: 'lexicon',
} satisfies Record<Exclude<AssetUseView['origin'], 'link'>, UsageGroup>;

export function groupAssetUses(entries: readonly AssetUseView[], limit: number) {
  const groups = new Map(usageGroups.map((key) => [key, [] as AssetUseView[]]));
  for (const entry of entries) {
    const key =
      entry.origin === 'link'
        ? entry.link?.manuscript_id != null
          ? 'attachment'
          : 'lexicon'
        : groupByOrigin[entry.origin];
    groups.get(key)!.push(entry);
  }
  let remaining = limit;
  return [...groups].flatMap(([key, group]) => {
    const visible = group.slice(0, remaining);
    remaining -= visible.length;
    return group.length > 0 ? [{ key, total: group.length, entries: visible }] : [];
  });
}
