import {
  ADTS,
  type AudioSample,
  BufferTarget,
  Conversion,
  CustomSource,
  EncodedPacketSink,
  FLAC,
  Input,
  MP3,
  MP4,
  OGG,
  Output,
  QTFF,
  WAVE,
  WEBM,
  WavOutputFormat,
  MkvOutputFormat,
} from 'mediabunny';

type PreviewSource = { url: string; byteSize: number | null; previewKind: 'audio' | 'video' };
const MAX_BYTES = 64 * 1024 * 1024;

// A validated, revocable local grant is the only source. No playlist, external URL or metadata.
function localInput(url: string, size: number, signal: AbortSignal) {
  return new Input({
    formats: [WAVE, WEBM, MP4, QTFF, FLAC, MP3, OGG, ADTS],
    source: new CustomSource({
      getSize: () => size,
      prefetchProfile: 'fileSystem',
      read: async (start, end) => {
        const response = await fetch(url, {
          signal,
          cache: 'no-store',
          redirect: 'error',
          headers: { Range: `bytes=${start}-${end - 1}` },
        });
        if (response.status !== 206 || !response.body) throw new Error('proof preview unavailable');
        return response.body;
      },
    }),
  });
}

// Conversion rounds partial samples to the nearest frame. At e.g. 44.1 kHz,
// keep only complete sample intervals wholly inside the selected milliseconds.
function insideClip(sample: AudioSample, seconds: number) {
  const { sampleRate, numberOfFrames, timestamp } = sample;
  const from = Math.max(0, Math.ceil(-timestamp * sampleRate - 1e-6));
  const to = Math.min(numberOfFrames, Math.floor((seconds - timestamp) * sampleRate + 1e-6));
  if (to <= from) return null;
  return from === 0 && to === numberOfFrames ? sample : sample.trim(from, to);
}

/** The player can seek, loop and replay only the selected samples, even on a blocked UI thread. */
export async function participantProofClip(
  { url, byteSize, previewKind }: PreviewSource,
  startMs: number,
  endMs: number,
  signal: AbortSignal,
): Promise<Blob> {
  signal.throwIfAborted();
  if (
    !/^jieyu-media:\/\/local\/[a-z0-9-]+$/i.test(url) ||
    !byteSize ||
    !Number.isSafeInteger(byteSize) ||
    byteSize < 0 ||
    !Number.isSafeInteger(startMs) ||
    !Number.isSafeInteger(endMs) ||
    startMs < 0 ||
    endMs <= startMs
  )
    throw new Error('invalid proof clip');
  const input = localInput(url, byteSize, signal);
  const target = new BufferTarget();
  // PCM has no encoder pre-roll or padding. Preserve the original clock in both containers.
  const video = previewKind === 'video';
  let frames = 0;
  const output = new Output({
    format: video ? new MkvOutputFormat() : new WavOutputFormat(),
    target,
  });
  let conversion: Conversion | undefined;
  const cancel = () => {
    if (conversion?.state === 'executing') void conversion.cancel().catch(() => {});
    input.dispose();
  };
  signal.addEventListener('abort', cancel, { once: true });
  target.on('write', ({ end }) => {
    if (end > MAX_BYTES) cancel();
  });
  try {
    conversion = await Conversion.init({
      input,
      output,
      tracks: 'primary',
      tags: {},
      showWarnings: false,
      copy: false,
      trim: { start: startMs / 1000, end: endMs / 1000 },
      audio: async (track) => {
        const rate = await track.getSampleRate();
        const channels = await track.getNumberOfChannels();
        const seconds = (endMs - startMs) / 1000;
        const sampleRate =
          rate * channels * seconds * 2 < MAX_BYTES - 65536 ? rate : Math.min(rate, 16000);
        return { codec: 'pcm-s16', sampleRate, process: (sample) => insideClip(sample, seconds) };
      },
      video: async (track) => {
        if (!video) return { discard: true };
        // Conversion clamps a frame straddling the in-point to zero. Discard that
        // frame if its original presentation timestamp precedes the selection.
        const packet = await new EncodedPacketSink(track).getPacket(startMs / 1000, {
          metadataOnly: true,
        });
        const leadingOverlap = packet !== null && packet.timestamp < startMs / 1000;
        const width = await track.getDisplayWidth();
        const height = await track.getDisplayHeight();
        return {
          codec: 'vp8',
          bitrate: 1_000_000,
          process(sample) {
            if (
              (leadingOverlap && sample.timestamp === 0) ||
              sample.timestamp >= (endMs - startMs) / 1000
            )
              return null;
            frames++;
            return sample;
          },
          ...(Math.max(width, height) <= 960
            ? {}
            : width > height
              ? { width: 960 }
              : { height: 960 }),
        };
      },
    });
    signal.throwIfAborted();
    if (
      !conversion.isValid ||
      conversion.discardedTracks.some(({ reason }) => reason !== 'discarded_by_user') ||
      !conversion.utilizedTracks.some((track) =>
        video ? track.isVideoTrack() : track.isAudioTrack(),
      )
    )
      throw new Error('unsupported proof clip');
    await conversion.execute();
    signal.throwIfAborted();
    if ((video && !frames) || !target.buffer?.byteLength || target.buffer.byteLength > MAX_BYTES)
      throw new Error('proof clip unavailable');
    return new Blob([target.buffer], {
      type: video ? 'video/x-matroska' : 'audio/wav',
    });
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
  }
}
