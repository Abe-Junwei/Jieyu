import { featureFlags } from '../ai/config/featureFlags';
import { SettingsWaveformScrollRow } from '../components/settings/SettingsWaveformScrollRow';
import { useId, useMemo, useState, useSyncExternalStore } from 'react';
import { readOpenProjectSession, subscribeOpenProjectSession } from '../desktop/openProjectSession';
import { readDesktopProjectHost } from '../desktop/projectReadHost';
import { DesktopDailyBackupPanel } from './DesktopDailyBackupPanel';
import { ModalPanel } from '../components/ui/ModalPanel';
import { SettingsAppearanceTab } from '../components/settings/SettingsAppearanceTab';
import { SettingsLanguageTab } from '../components/settings/SettingsLanguageTab';
import { SettingsTabBar } from '../components/settingsModalPrimitives';
import { DesktopShortcutSettings } from '../components/settings/DesktopShortcutSettings';
import { getSettingsModalMessages } from '../i18n/messages';
import { t, type Locale } from '../i18n';
import type { ThemeMode } from '../components/settings/settingsConstants';
import type { UiFontScaleMode } from '../utils/panelAdaptiveLayout';
import '../styles/panels/settings-modal.css';

export function DesktopSettingsDialog(props: {
  isOpen: boolean;
  onClose: () => void;
  locale: Locale;
  appearanceControl?: import('react').ComponentProps<
    typeof SettingsAppearanceTab
  >['appearanceControl'];
  themeMode: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  onLocaleChange: (locale: Locale) => void | Promise<void>;
  fontScale: number;
  fontScaleMode: UiFontScaleMode;
  onFontScaleChange: (scale: number) => void;
  onFontScaleModeChange: (mode: UiFontScaleMode) => void;
}) {
  const msg = getSettingsModalMessages(props.locale);
  const [activeTab, setActiveTab] = useState<
    'appearance' | 'shortcuts' | 'language' | 'playback' | 'backup'
  >('appearance');
  const tabId = useId();
  const projectSession = useSyncExternalStore(subscribeOpenProjectSession, readOpenProjectSession);
  const host = projectSession === null ? null : readDesktopProjectHost();
  const backupHost =
    host?.listDailyBackups && host.restoreDailyBackup
      ? { list: host.listDailyBackups, restore: host.restoreDailyBackup, host }
      : null;
  const tabs = [
    { id: 'appearance' as const, label: msg.tabAppearance },
    { id: 'shortcuts' as const, label: msg.tabShortcuts },
    { id: 'language' as const, label: msg.tabLanguage },
    ...(featureFlags.desktopWaveformPlaybackScrollV1Enabled
      ? [{ id: 'playback' as const, label: msg.tabPlayback }]
      : []),
    ...(backupHost
      ? [{ id: 'backup' as const, label: t(props.locale, 'app.desktopRead.backupTab') }]
      : []),
  ];
  const localeOptions = useMemo(
    () => [
      { value: 'zh-CN' as const, label: msg.localeChinese },
      { value: 'en-US' as const, label: msg.localeEnglish },
    ],
    [msg],
  );

  return (
    <ModalPanel
      isOpen={props.isOpen}
      onClose={props.onClose}
      topmost
      className="pnl-settings-modal pnl-desktop-settings-dialog panel-design-match panel-design-match-dialog"
      ariaLabel={msg.title}
      title={msg.title}
      closeLabel={t(props.locale, 'app.shortcutSettings.close')}
      headerClassName="settings-modal-header"
      bodyClassName="settings-modal-body"
      titleClassName="settings-modal-title"
    >
      <div className="settings-layout">
        <SettingsTabBar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          tabs={tabs}
          idPrefix={tabId}
          label={msg.title}
        />
        <div
          key={activeTab}
          className="settings-tab-content"
          role="tabpanel"
          id={`${tabId}-panel`}
          aria-labelledby={`${tabId}-${activeTab}`}
          tabIndex={0}
        >
          {props.isOpen && activeTab === 'appearance' && (
            <SettingsAppearanceTab
              appearanceControl={props.appearanceControl}
              themeMode={props.themeMode}
              fontScale={props.fontScale}
              fontScaleMode={props.fontScaleMode}
              onThemeChange={props.onThemeChange}
              onFontScaleChange={props.onFontScaleChange}
              onFontScaleModeChange={props.onFontScaleModeChange}
              msg={msg}
            />
          )}
          {props.isOpen && activeTab === 'shortcuts' && (
            <DesktopShortcutSettings locale={props.locale} />
          )}
          {props.isOpen &&
            activeTab === 'playback' &&
            featureFlags.desktopWaveformPlaybackScrollV1Enabled && (
              <SettingsWaveformScrollRow locale={props.locale} />
            )}
          {props.isOpen &&
            activeTab === 'backup' &&
            backupHost !== null &&
            projectSession !== null && (
              <DesktopDailyBackupPanel
                sessionId={projectSession}
                listDailyBackups={backupHost.list}
                restoreDailyBackup={backupHost.restore}
                listSourceAlignmentBackups={backupHost.host.listSourceAlignmentBackups}
                restoreSourceAlignmentBackup={backupHost.host.restoreSourceAlignmentBackup}
              />
            )}
          {props.isOpen && activeTab === 'language' && (
            <SettingsLanguageTab
              locale={props.locale}
              localeOptions={localeOptions}
              onLocaleChange={props.onLocaleChange}
              msg={msg}
            />
          )}
        </div>
      </div>
    </ModalPanel>
  );
}
