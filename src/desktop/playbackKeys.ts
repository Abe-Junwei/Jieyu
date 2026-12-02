import type { Locale } from '../i18n';
import {
  formatKeyComboForDisplay,
  getEffectiveKeymap,
  matchKeyEvent,
} from '../services/KeybindingService';

export function playbackKeyAction(event: KeyboardEvent): 'playPause' | 'playSegment' | null {
  if (event.defaultPrevented || event.isComposing) return null;
  const target = event.target instanceof HTMLElement ? event.target : null;
  if (target?.closest('[role="dialog"]')) return null;
  if (target?.closest('button, summary, a[href], [role="button"]')) return null;
  const tag = target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
    return null;
  }
  const keymap = getEffectiveKeymap();
  const playPause = keymap.get('playPause');
  if (playPause && matchKeyEvent(event, playPause)) return 'playPause';
  const playSegment = keymap.get('playSegment');
  if (playSegment && matchKeyEvent(event, playSegment)) return 'playSegment';
  return null;
}

/** The hint and runtime action share the effective user binding. */
export function playbackKeyLabel(locale: Locale): string {
  return formatKeyComboForDisplay(getEffectiveKeymap().get('playPause') ?? '', locale);
}
