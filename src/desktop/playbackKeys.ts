import {
  formatKeyComboForDisplay,
  getEffectiveKeymap,
  matchKeyEvent,
} from '../services/KeybindingService';

const replayKeys = ['replayBack', 'pausePlayback', 'seekForward'] as const;
export type ReplayKey = (typeof replayKeys)[number];
type PlaybackKey = 'playPause' | 'playSegment' | ReplayKey;

export function replayKeyHint(action: ReplayKey | 'undo' | 'redo'): string | null {
  const keymap = getEffectiveKeymap();
  const combo = keymap.get(action);
  if (!combo) return null;
  const alternatives = combo
    .toLowerCase()
    .split('|')
    .map((key) => key.trim());
  const occupied = [...keymap].some(
    ([id, key]) =>
      id !== action &&
      key
        .toLowerCase()
        .split('|')
        .some((part) => alternatives.includes(part.trim())),
  );
  return occupied ? null : formatKeyComboForDisplay(combo);
}

export function playbackKeyAction(event: KeyboardEvent, replayEnabled = false): PlaybackKey | null {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return null;
  const target = event.target instanceof HTMLElement ? event.target : null;
  if (target?.closest('summary, a[href], [role="textbox"], [role="dialog"], [role="menu"]'))
    return null;
  // Pending segments and points use native buttons as navigable timeline targets.
  const focusedButton = target?.hasAttribute('data-timeline-target')
    ? null
    : target?.closest('button, [role="button"]');
  const playbackButton = focusedButton?.closest(
    '[data-testid="desktop-playback-bar"], .desktop-tx-range-controls',
  );
  if (focusedButton && !playbackButton) return null;
  const tag = target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable)
    return null;
  const keymap = getEffectiveKeymap();
  for (const action of ['playPause', 'playSegment'] as const) {
    const combo = keymap.get(action);
    if (combo && matchKeyEvent(event, combo)) return focusedButton ? null : action;
  }
  if (
    !replayEnabled ||
    target?.ownerDocument.querySelector(
      '[role="dialog"][aria-modal="true"], dialog[open], details[open] > [role="menu"]',
    )
  )
    return null;
  const matching = [...keymap].filter(([, combo]) => matchKeyEvent(event, combo));
  if (matching.length !== 1) return null;
  return replayKeys.find((action) => action === matching[0]?.[0]) ?? null;
}
