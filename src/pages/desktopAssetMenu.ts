import { t, type Locale } from '../i18n';
import type { AssetLifecycleAction } from './useDesktopAssetLifecycleController';
export type AssetLibraryView = 'preview' | 'info' | 'uses' | 'associate' | 'manage';
export function assetMenuItems(
  deleted: boolean,
  locale: Locale,
  open: (view: AssetLibraryView) => void,
  lifecycle: (action: AssetLifecycleAction) => void,
  reminderDue = false,
  unresolved = false,
) {
  const views: {
    view: AssetLibraryView;
    key: 'preview' | 'info' | 'uses' | 'associateMenu' | 'editAssociations';
  }[] = [
    { view: 'preview', key: 'preview' },
    { view: 'info', key: 'info' },
    { view: 'uses', key: 'uses' },
    ...(!deleted
      ? [
          { view: 'associate' as const, key: 'associateMenu' as const },
          { view: 'manage' as const, key: 'editAssociations' as const },
        ]
      : []),
  ];
  const actions: AssetLifecycleAction[] = deleted ? ['restore', 'reminder', 'purge'] : ['delete'];
  return [
    ...views.map(({ view, key }) => ({
      label: t(locale, `app.assets.${key}`),
      onClick: () => open(view),
    })),
    ...actions.map((action) => ({
      label: t(locale, `app.assets.life.${action}`),
      danger: action === 'delete' || action === 'purge',
      disabled: action === 'reminder' ? !reminderDue : unresolved,
      onClick: () => lifecycle(action),
    })),
  ];
}
