import type { DictKey } from '../i18n/dictKeys';

export type DesktopMediaProbe =
  | { status: 'ready' | 'ready-video-only'; durationSec: number }
  | { status: 'no-audio' | 'unsupported-or-damaged' | 'unknown-duration' | 'unavailable' };

export function isQualifiedMedia(status: string | undefined | null) {
  return status === 'ready' || status === 'ready-video-only';
}

export function qualificationDictKey(status: string): DictKey {
  return `app.assets.qualification.${status.replace(/-(\w)/g, (_, c: string) => c.toUpperCase())}` as DictKey;
}

/** Preview duration is independent of source qualification. Never use it to enable transcription. */
export function assetPreviewDuration(candidate: {
  mediaQualification: DesktopMediaProbe | null;
  previewDurationSec?: number;
}) {
  const result = candidate.mediaQualification;
  return result && 'durationSec' in result ? result.durationSec : candidate.previewDurationSec;
}
