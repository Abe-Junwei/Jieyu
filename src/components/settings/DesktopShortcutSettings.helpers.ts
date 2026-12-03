import { DEFAULT_KEYBINDINGS, type KeybindingEntry } from '../../services/KeybindingService';
import { t, type DictKey, type Locale } from '../../i18n';

// Only actions that read the effective keymap in desktop playbackKeys/edgeKeys.
const actions: Record<string, DictKey> = {
  playPause: 'app.shortcutSettings.playPause',
  playSegment: 'app.desktopTranscription.playSegment',
  undo: 'app.shortcutSettings.undo',
  redo: 'app.shortcutSettings.redo',
  cycleEdge: 'app.desktopTranscription.cycleEdge',
  nudgeEdgeBack: 'app.shortcutSettings.back',
  nudgeEdgeForward: 'app.shortcutSettings.forward',
  nudgeEdgeBackCoarse: 'app.shortcutSettings.backCoarse',
  nudgeEdgeForwardCoarse: 'app.shortcutSettings.forwardCoarse',
  deleteSegment: 'app.desktopTranscription.deleteSegment',
};

const replayActions: Record<string, DictKey> = {
  replayBack: 'app.desktopTranscription.replayBack',
  pausePlayback: 'transcription.wave.toolbar.pause',
  seekForward: 'app.desktopTranscription.seekForward',
};

export const desktopShortcutEntries = Object.keys(actions).flatMap((id) => {
  const entry = DEFAULT_KEYBINDINGS.find((item) => item.id === id);
  return entry ? [entry] : [];
});

export function shortcutLabel(locale: Locale, entry: KeybindingEntry): string {
  return t(locale, (actions[entry.id] ?? replayActions[entry.id])!);
}

function normalizedAlternatives(combo: string): string[] {
  return combo.split('|').flatMap((alternative) => {
    const parts = alternative.toLowerCase().split('+');
    const key = parts.pop() ?? '';
    const modifiers = [[], ['ctrl'], ['meta'], ['ctrl', 'meta']].filter((set) =>
      parts.includes('mod')
        ? set.length > 0 && ['ctrl', 'meta'].every((m) => !parts.includes(m) || set.includes(m))
        : ['ctrl', 'meta'].every((m) => set.includes(m) === parts.includes(m)),
    );
    return modifiers.map((set) =>
      [...set, ...['shift', 'alt'].filter((modifier) => parts.includes(modifier)), key].join('+'),
    );
  });
}

export function sameShortcut(left: string, right: string): boolean {
  const alternatives = new Set(normalizedAlternatives(left));
  return normalizedAlternatives(right).some((key) => alternatives.has(key));
}

export function shortcutConflict(
  id: string,
  combo: string,
  overrides: ReadonlyMap<string, string>,
): KeybindingEntry | undefined {
  // Replay is active alongside the configurable actions, even though it is not editable here.
  return DEFAULT_KEYBINDINGS.filter(
    (entry) => entry.id in actions || entry.id in replayActions,
  ).find(
    (entry) => entry.id !== id && sameShortcut(combo, overrides.get(entry.id) ?? entry.defaultKey),
  );
}
