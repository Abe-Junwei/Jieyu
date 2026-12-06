export type DesktopMediaProbe =
  | { status: 'ready'; durationSec: number }
  | { status: 'no-audio' | 'unsupported-or-damaged' | 'unknown-duration' | 'unavailable' };
