/** Product home is Dashboard. Unset means the default-on path; `0`/`false` keeps the legacy harness. */
export const dashboardEnabled = !/^(0|false)$/i.test(
  process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED?.trim() ?? '',
);
/** Dashboard opens with Open project…; the legacy harness still says Open folder. */
export const openProjectButton =
  /^(Open folder|打开文件夹|Open project…|打开项目…|app\.desktopRead\.openFolder)$/;
