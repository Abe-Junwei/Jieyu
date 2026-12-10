import { probeDesktopMedia } from './mediaProbe';

/** Verified timeline endpoint, including any silent video tail. */
export async function probeSourceMediaDuration(
  decoder: string | null,
  file: string,
): Promise<number> {
  const result = await probeDesktopMedia(decoder, file, new AbortController().signal, 'source');
  if (result.status !== 'ready') throw new Error('transcription asset duration cannot be verified');
  return result.durationSec;
}
