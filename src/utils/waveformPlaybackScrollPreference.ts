import { createLogger } from '../observability/logger';
import { isPlaybackScrollMode, type PlaybackScrollMode } from './timelinePlaybackFollow';

export const WAVEFORM_PLAYBACK_SCROLL_KEY = 'jieyu:waveform-playback-scroll-mode';
const CHANGED = 'jieyu:waveform-playback-scroll-changed';
const log = createLogger('waveformPlaybackScrollPreference');

export function readPlaybackScrollMode(): PlaybackScrollMode {
  try {
    const value = localStorage.getItem(WAVEFORM_PLAYBACK_SCROLL_KEY);
    return isPlaybackScrollMode(value) ? value : 'center';
  } catch {
    return 'center';
  }
}

export function writePlaybackScrollMode(mode: PlaybackScrollMode): void {
  try {
    localStorage.setItem(WAVEFORM_PLAYBACK_SCROLL_KEY, mode);
  } catch (error) {
    log.warn('Playback scroll preference could not be saved', { error: String(error) });
  }
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: mode }));
}

export function subscribePlaybackScrollMode(
  listener: (mode: PlaybackScrollMode, activeChoice: boolean) => void,
): () => void {
  const local = (event: Event) => {
    const value: unknown = (event as CustomEvent<unknown>).detail;
    if (isPlaybackScrollMode(value)) listener(value, true);
  };
  const remote = (event: StorageEvent) => {
    if (event.key === WAVEFORM_PLAYBACK_SCROLL_KEY || event.key === null) {
      listener(readPlaybackScrollMode(), false);
    }
  };
  window.addEventListener(CHANGED, local);
  window.addEventListener('storage', remote);
  return () => {
    window.removeEventListener(CHANGED, local);
    window.removeEventListener('storage', remote);
  };
}
