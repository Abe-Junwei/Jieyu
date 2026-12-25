function enabled(value: string | undefined, fallback: boolean) {
  if (/^(1|true)$/i.test(value?.trim() ?? '')) return true;
  if (/^(0|false)$/i.test(value?.trim() ?? '')) return false;
  return fallback;
}

/** Product home is Dashboard. Unset means the default-on path; `0`/`false` keeps the legacy harness. */
export const dashboardEnabled = enabled(process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED, true);
/** Dashboard opens with Open project…; the legacy harness still says Open folder. */
export const openProjectButton =
  /^(Open folder|打开文件夹|Open project…|打开项目…|app\.desktopRead\.openFolder)$/;
export const projectAssetsEnabled = enabled(
  process.env.VITE_DESKTOP_PROJECT_ASSETS_V1_ENABLED,
  true,
);
