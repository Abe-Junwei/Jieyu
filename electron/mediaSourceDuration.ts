import { probeDesktopMedia } from './mediaProbe';

/** Candidate audio endpoint, independent of a video's picture/container timeline. */
export async function probeSourceAudioDuration(
  decoder: string | null,
  file: string,
): Promise<number> {
  const result = await probeDesktopMedia(decoder, file, new AbortController().signal, 'audio');
  if (result.status !== 'ready') throw new Error('transcription asset duration cannot be verified');
  return result.durationSec;
}
