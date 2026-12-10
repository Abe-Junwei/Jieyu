import { t, type Locale } from '../i18n';
import type { AssetLifecycleAction } from './useDesktopAssetLifecycleController';
export type AssetLibraryView = 'preview' | 'info' | 'uses' | 'associate' | 'manage';
export function assetMenuItems(
  locale: Locale,
  open: (view: AssetLibraryView) => void,
  lifecycle: (action: AssetLifecycleAction) => void,
  unresolved = false,
) {
  const views: {
    view: AssetLibraryView;
    key: 'preview' | 'info' | 'uses' | 'associateMenu' | 'editAssociations';
  }[] = [
    { view: 'preview', key: 'preview' },
    { view: 'info', key: 'info' },
    { view: 'uses', key: 'uses' },
  ];
  return [
    ...views.map(({ view, key }) => ({
      label: t(locale, `app.assets.${key}`),
      onClick: () => open(view),
    })),
    {
      label: t(locale, 'app.assets.life.delete'),
      danger: true,
      disabled: unresolved,
      onClick: () => lifecycle('delete'),
    },
  ];
}
