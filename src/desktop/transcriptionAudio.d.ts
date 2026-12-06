export function pcmWav(bytes: Buffer): {
  sampleRate: number;
  channels: number;
  duration: number;
  slice(start: number, end: number): Buffer;
};
export function wrapPcm16(pcm: Buffer, sampleRate: number, channels: number): Buffer;
