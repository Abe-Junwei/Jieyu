import { useCallback, useMemo } from 'react';
import { OptionGroup, SettingRow, SettingsSection } from '../settingsModalPrimitives';
import type { SettingsModalMessages } from '../../i18n/messages';
import type { ThemeMode } from './settingsConstants';
import type { UiFontScaleMode } from '../../utils/panelAdaptiveLayout';

import type { Appearance } from '../../utils/desktopAppearance';

interface SettingsAppearanceTabProps {
  appearanceControl?:
    undefined | { value: Appearance; failed: boolean; select(value: Appearance): void };
  themeMode: ThemeMode;
  fontScale: number;
  fontScaleMode: UiFontScaleMode;
  onThemeChange: (mode: ThemeMode) => void;
  onFontScaleModeChange: (mode: UiFontScaleMode) => void;
  onFontScaleChange: (scale: number) => void;
  previewLabel?: string;
  msg: SettingsModalMessages;
}

export function SettingsAppearanceTab({
  appearanceControl,
  themeMode,
  fontScale,
  fontScaleMode,
  onThemeChange,
  onFontScaleModeChange,
  onFontScaleChange,
  msg,
  previewLabel,
}: SettingsAppearanceTabProps) {
  const themeOptions = useMemo(
    () => [
      { value: 'light' as const, label: msg.themeLight },
      { value: 'dark' as const, label: msg.themeDark },
      { value: 'system' as const, label: msg.themeSystem },
    ],
    [msg],
  );

  const fontScaleModeOptions = useMemo(
    () => [
      { value: 'auto' as const, label: msg.fontScaleModeAuto },
      { value: 'manual' as const, label: msg.fontScaleModeManual },
    ],
    [msg],
  );

  const handleFontScaleInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      onFontScaleChange(Number(e.target.value));
    },
    [onFontScaleChange],
  );

  const handleFontScaleReset = useCallback(() => {
    onFontScaleModeChange('auto');
  }, [onFontScaleModeChange]);

  return (
    <div className="settings-sections-stack">
      {appearanceControl && (
        <SettingsSection title={msg.paletteLabel}>
          <div className="desktop-palette" role="radiogroup" aria-label={msg.paletteLabel}>
            {(['ink', 'qing'] as const).map((value) => (
              <label key={value} className="desktop-palette-choice" data-palette={value}>
                <span className="desktop-palette-sample" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                <input
                  type="radio"
                  name="desktop-palette"
                  value={value}
                  checked={appearanceControl.value === value}
                  onChange={() => appearanceControl.select(value)}
                  onClick={() => {
                    if (appearanceControl.value === value) appearanceControl.select(value);
                  }}
                />
                {value === 'ink' ? msg.paletteInk : msg.paletteQing}
              </label>
            ))}
          </div>
          {appearanceControl.failed && (
            <p role="status" className="desktop-palette-error">
              {msg.paletteUnsaved}
            </p>
          )}
        </SettingsSection>
      )}
      <SettingsSection title={msg.themeLabel}>
        <OptionGroup value={themeMode} options={themeOptions} onChange={onThemeChange} />
      </SettingsSection>

      <SettingsSection title={msg.fontScaleLabel}>
        <SettingRow label={msg.fontScaleModeLabel}>
          <OptionGroup
            value={fontScaleMode}
            options={fontScaleModeOptions}
            onChange={onFontScaleModeChange}
          />
        </SettingRow>
        <div className="settings-font-scale-row">
          <input
            type="range"
            className="settings-font-scale-slider"
            aria-label={msg.fontScaleLabel}
            min={0.85}
            max={1.4}
            step={0.05}
            value={fontScale}
            onChange={handleFontScaleInput}
            disabled={fontScaleMode === 'auto'}
          />
          <span className="settings-font-scale-value">{Math.round(fontScale * 100)}%</span>
          {fontScaleMode !== 'auto' && (
            <button
              type="button"
              className="settings-font-scale-reset-btn"
              onClick={handleFontScaleReset}
            >
              {msg.fontScaleReset}
            </button>
          )}
        </div>
        {previewLabel && (
          <div className="settings-preview">
            <span>{previewLabel}</span>田野笔记　Field notes　[ŋa˧]
          </div>
        )}
      </SettingsSection>
    </div>
  );
}
