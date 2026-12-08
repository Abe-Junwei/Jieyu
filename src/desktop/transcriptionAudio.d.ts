export const DESKTOP_MEDIA_PROBE_SAMPLE_RATE: 16000;

export function pcmWav(bytes: Buffer): {
  sampleRate: number;
  channels: number;
  duration: number;
  slice(start: number, end: number): Buffer;
};
export function wrapPcm16(pcm: Buffer, sampleRate: number, channels: number): Buffer;

export function hasMovingVideoStream(banner: string): boolean;
