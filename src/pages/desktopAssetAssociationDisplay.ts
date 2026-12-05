import { formatMsSpan } from '../utils/timeMs';
import type { AssetTargetView } from '../app/desktopProjectReadPageAccess';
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
