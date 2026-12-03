// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { SettingsWaveformScrollRow } from './SettingsWaveformScrollRow';
import { WAVEFORM_PLAYBACK_SCROLL_KEY } from '../../utils/waveformPlaybackScrollPreference';

afterEach(() => {
  cleanup();
  localStorage.clear();
});
it('writes the choice and reads it after remount; accepts remote updates', () => {
  const view = render(<SettingsWaveformScrollRow locale="en-US" />);
  expect(screen.getByRole('button', { name: 'Centered' }).getAttribute('aria-pressed')).toBe(
    'true',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Off' }));
  expect(localStorage.getItem(WAVEFORM_PLAYBACK_SCROLL_KEY)).toBe('off');
  view.unmount();
  render(<SettingsWaveformScrollRow locale="en-US" />);
  expect(screen.getByRole('button', { name: 'Off' }).getAttribute('aria-pressed')).toBe('true');
  localStorage.setItem(WAVEFORM_PLAYBACK_SCROLL_KEY, 'page');
  fireEvent(window, new StorageEvent('storage', { key: WAVEFORM_PLAYBACK_SCROLL_KEY }));
  expect(screen.getByRole('button', { name: 'Page' }).getAttribute('aria-pressed')).toBe('true');
});
