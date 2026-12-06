import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { hashAssetFile } from '../db/desktop/projectAssetFiles';
import { assetFileStamp } from '../db/desktop/projectAssetContent';
import { pcmWav } from './transcriptionAudio';
import type { ProjectAudioDecoder } from './transcriptionTypes';

export async function projectTranscriptionAudio(
  file: string,
  sha256: string,
  duration: number,
  accept: readonly { format: string; sampleRate: number; channels: number }[],
  signal: AbortSignal,
  decode?: ProjectAudioDecoder,
) {
  if (decode) {
    const format = accept.find((item) => item.format === 'wav-pcm16');
    if (!format) throw new Error('unsupported transcription audio');
    const stamp = assetFileStamp(file);
    if ((await hashAssetFile(file)) !== sha256 || assetFileStamp(file) !== stamp)
      throw new Error('media hash does not match');
    signal.throwIfAborted();
    return {
      sampleRate: format.sampleRate,
      channels: format.channels,
      duration,
      async slice(start: number, end: number) {
        signal.throwIfAborted();
        if (assetFileStamp(file) !== stamp) throw new Error('media changed during transcription');
        const bytes = await decode(file, start, end, format.sampleRate, format.channels, signal);
        signal.throwIfAborted();
        if (assetFileStamp(file) !== stamp) throw new Error('media changed during transcription');
        const audio = pcmWav(Buffer.from(bytes));
        if (
          audio.sampleRate !== format.sampleRate ||
          audio.channels !== format.channels ||
          Math.abs(audio.duration - (end - start)) > 1 / format.sampleRate
        )
          throw new Error('transcription decoder returned invalid audio');
        return bytes;
      },
    };
  }
  // shortcut: without a desktop decoder, the existing PCM16 path remains capped at 64 MiB.
  if (statSync(file).size > 64 * 1024 * 1024) throw new Error('transcription audio is too large');
  const bytes = readFileSync(file);
  if (createHash('sha256').update(bytes).digest('hex') !== sha256)
    throw new Error('media hash does not match');
  const audio = pcmWav(bytes);
  if (
    !accept.some(
      (item) =>
        item.format === 'wav-pcm16' &&
        item.sampleRate === audio.sampleRate &&
        item.channels === audio.channels,
    )
  )
    throw new Error('unsupported transcription audio');
  return audio;
}
