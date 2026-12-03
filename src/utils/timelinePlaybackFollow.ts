export const PLAYBACK_SCROLL_MODES = ['off', 'page', 'center'] as const;
export type PlaybackScrollMode = (typeof PLAYBACK_SCROLL_MODES)[number];

export function isPlaybackScrollMode(value: unknown): value is PlaybackScrollMode {
  return PLAYBACK_SCROLL_MODES.some((mode) => mode === value);
}

export function playbackFollowScrollTarget(input: {
  mode: PlaybackScrollMode;
  time: number;
  pxPerSec: number;
  width: number;
  scrollLeft: number;
  maxScroll: number;
  locate?: boolean;
}): number {
  const { mode, time, pxPerSec, width, scrollLeft, maxScroll, locate } = input;
  const clamp = (value: number) => Math.max(0, Math.min(Math.max(0, maxScroll), value));
  if (!(width > 0 && pxPerSec > 0) || !Number.isFinite(time)) return clamp(scrollLeft);
  const head = Math.max(0, time) * pxPerSec;
  if (mode === 'center') return clamp(head - width / 2);
  if (mode === 'off') return clamp(scrollLeft);
  const position = head - scrollLeft;
  // Native scroll offsets round to half pixels; do not flip again on that rounding alone.
  if (locate === true || position > width * 0.85 + 0.5) return clamp(head - width * 0.15);
  if (position < width * 0.15 - 0.5) return clamp(head - width * 0.85);
  return clamp(scrollLeft);
}
