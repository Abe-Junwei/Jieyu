import { PanelButton } from '../components/ui/PanelButton';
import { useId, useState } from 'react';
import { DesktopSettingsBackups } from './DesktopSettingsBackups';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { ModalPanel } from '../components/ui/ModalPanel';
import { SettingsAppearanceTab } from '../components/settings/SettingsAppearanceTab';

import { SettingsTabBar } from '../components/settingsModalPrimitives';
import { DesktopShortcutSettings } from '../components/settings/DesktopShortcutSettings';
import { getSettingsModalMessages } from '../i18n/messages';
import { t, type Locale } from '../i18n';
import type { ThemeMode } from '../components/settings/settingsConstants';
import type { UiFontScaleMode } from '../utils/panelAdaptiveLayout';
import '../styles/panels/settings-modal.css';

export function DesktopSettingsDialog(props: {
  initialTab?: 'appearance' | 'backup';
  isOpen: boolean;
  onClose: () => void;
  locale: Locale;
  appearanceControl?: import('react').ComponentProps<
    typeof SettingsAppearanceTab
  >['appearanceControl'];
  themeMode: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  onLocaleChange: (locale: Locale) => void | Promise<void>;
  fontSaved?: boolean;
  fontScale: number;
  fontScaleMode: UiFontScaleMode;
  onFontScaleChange: (scale: number) => void;
  onFontScaleModeChange: (mode: UiFontScaleMode) => void;
}) {
  const msg = getSettingsModalMessages(props.locale);
  const [activeTab, setActiveTab] = useState<'appearance' | 'shortcuts' | 'backup'>(
    props.initialTab ?? 'appearance',
  );
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<Locale | null>(null);
  const tabId = useId();
  const tabs = [
    {
      id: 'appearance' as const,
      label: t(props.locale, 'app.desktopRead.interfaceTab'),
      icon: <JieyuIcon name="Monitor" />,
    },
    { id: 'shortcuts' as const, label: msg.tabShortcuts, icon: <JieyuIcon name="Keyboard" /> },
    {
      id: 'backup' as const,
      label: t(props.locale, 'app.desktopRead.backupTab'),
      icon: <JieyuIcon name="Archive" />,
    },
  ];
  async function changeLanguage(locale: Locale) {
    setFailed(null);
    try {
      await props.onLocaleChange(locale);
    } catch {
      setFailed(locale);
    }
  }
  return (
    <ModalPanel
      isOpen={props.isOpen}
      onClose={() => {
        if (!busy) props.onClose();
      }}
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
          disabled={busy}
          onTabChange={setActiveTab}
          tabs={tabs}
          idPrefix={tabId}
          label={msg.title}
        />
        <div
          key={activeTab}
          data-tab={activeTab}
          className="settings-tab-content"
          role="tabpanel"
          id={`${tabId}-panel`}
          aria-labelledby={`${tabId}-${activeTab}`}
          tabIndex={0}
        >
          {activeTab === 'appearance' && <h2>{tabs.find((tab) => tab.id === activeTab)?.label}</h2>}
          {props.isOpen && activeTab === 'appearance' && (
            <>
              <label className="settings-locale dialog-field-label">
                <JieyuIcon name="Languages" />
                {msg.localeLabel}
                <select
                  className="input"
                  value={props.locale}
                  onChange={(event) => void changeLanguage(event.currentTarget.value as Locale)}
                >
                  <option value="zh-CN">
                    {t(props.locale, 'app.desktopRead.simplifiedChinese')}
                  </option>
                  <option value="en-US">{msg.localeEnglish}</option>
                </select>
              </label>
              {failed && (
                <div role="alert">
                  {t(props.locale, 'app.desktopRead.languageFailed')}
                  <PanelButton type="button" onClick={() => void changeLanguage(failed)}>
                    {t(props.locale, 'app.errorBoundary.retry')}
                  </PanelButton>
                </div>
              )}
            </>
          )}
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
              previewLabel={t(props.locale, 'app.desktopRead.fontPreview')}
            />
          )}
          {activeTab === 'appearance' && props.fontSaved === false && (
            <p role="alert">{msg.paletteUnsaved}</p>
          )}
          {props.isOpen && activeTab === 'shortcuts' && (
            <DesktopShortcutSettings locale={props.locale} />
          )}
          {props.isOpen && activeTab === 'backup' && (
            <DesktopSettingsBackups onClose={props.onClose} onBusyChange={setBusy} />
          )}
        </div>
      </div>
    </ModalPanel>
  );
}
