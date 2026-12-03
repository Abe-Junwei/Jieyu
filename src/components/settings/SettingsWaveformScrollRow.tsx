import { useEffect, useState } from 'react';
import { OptionGroup, SettingRow } from '../settingsModalPrimitives';
import { PLAYBACK_SCROLL_MODES } from '../../utils/timelinePlaybackFollow';
import {
  readPlaybackScrollMode,
  subscribePlaybackScrollMode,
  writePlaybackScrollMode,
} from '../../utils/waveformPlaybackScrollPreference';
import { t, type Locale } from '../../i18n';

export function SettingsWaveformScrollRow({ locale }: { locale: Locale }) {
  const [mode, setMode] = useState(readPlaybackScrollMode);
  useEffect(() => subscribePlaybackScrollMode((next) => setMode(next)), []);
  return (
    <SettingRow label={t(locale, 'app.waveformScroll.mode')}>
      <OptionGroup
        value={mode}
        options={PLAYBACK_SCROLL_MODES.map((value) => ({
          value,
          label: t(locale, `app.waveformScroll.${value}`),
        }))}
        onChange={writePlaybackScrollMode}
      />
    </SettingRow>
  );
}
