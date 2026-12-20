import { desktopAudioTimelineFilter, isDesktopVideoContainer } from './mediaAudioDecode';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { watchMediaCommand } from './projectMedia';

const run = promisify(execFile);

// shortcut: video tiles decode from the origin to preserve stream offsets; add timestamp-aware seeking if profiling warrants it.
function segmentInput(file: string, start: number, seconds: number) {
  return [
    '-nostdin',
    '-v',
    'error',
    '-xerror',
    ...(isDesktopVideoContainer(file) ? [] : ['-ss', start.toFixed(6), '-t', seconds.toFixed(6)]),
    '-protocol_whitelist',
    'file,pipe',
    '-format_whitelist',
    'wav,mp3,mov,aac,flac,ogg,aiff,caf',
    '-i',
    file,
  ];
}

export async function decodeWaveformSamples(
  ffmpeg: string,
  file: string,
  start: number,
  seconds: number,
  signal: AbortSignal,
) {
  const { stdout } = await watchMediaCommand(
    run(
      ffmpeg,
      [
        ...segmentInput(file, start, seconds),
        '-map',
        '0:a:0',
        '-vn',
        ...(isDesktopVideoContainer(file)
          ? [
              '-af',
              `${desktopAudioTimelineFilter(file, start + seconds)},atrim=start=${start}:end=${start + seconds},asetpts=PTS-STARTPTS`,
              '-t',
              seconds.toFixed(6),
            ]
          : []),
        '-ac',
        '1',
        '-ar',
        '48000',
        '-f',
        's16le',
        'pipe:1',
      ],
      { encoding: 'buffer', maxBuffer: 4 * 1024 * 1024, timeout: 10000, windowsHide: true, signal },
    ),
  );
  if (stdout.length === 0 || stdout.length % 2 !== 0)
    throw new Error('Waveform sample decoder returned invalid PCM');
  return new Uint8Array(stdout);
}

export async function decodeSpectrogramTile(
  ffmpeg: string,
  file: string,
  start: number,
  seconds: number,
  columns: number,
  signal: AbortSignal,
) {
  // Feed the FFT audio on both sides of a tile boundary before cropping to the visible range.
  const secondsPerColumn = seconds / columns;
  const contextColumns = Math.min(256, Math.ceil(0.05 / secondsPerColumn));
  const left = Math.min(contextColumns, Math.floor(start / secondsPerColumn));
  const decodeStart = Math.max(0, start - left * secondsPerColumn);
  const decodeSeconds = (columns + left + contextColumns) * secondsPerColumn;
  const fftWidth = columns + left + contextColumns;
  // An integer sample count per column avoids accumulating a fractional hop across a tile.
  const samplesPerColumn = Math.ceil(16000 * secondsPerColumn);
  const sampleRate = Math.min(24000, Math.round(samplesPerColumn / secondsPerColumn));
  const sampleCount = Math.max(1, Math.round(decodeSeconds * sampleRate));
  const filter = [
    `[0:a:0]${isDesktopVideoContainer(file) ? `${desktopAudioTimelineFilter(file, decodeStart + decodeSeconds)},atrim=start=${decodeStart}:end=${decodeStart + decodeSeconds},asetpts=PTS-STARTPTS,` : ''}aformat=channel_layouts=mono`,
    `aresample=${sampleRate}`,
    `apad=whole_len=${sampleCount}`,
    `atrim=end_sample=${sampleCount}`,
    `showspectrumpic=s=${fftWidth}x256:legend=0:color=moreland:scale=log:drange=78:stop=8000`,
    `crop=w=${columns}:h=256:x=${left}:y=0:exact=1[spec]`,
  ].join(',');
  const { stdout } = await watchMediaCommand(
    run(
      ffmpeg,
      [
        ...segmentInput(file, decodeStart, decodeSeconds),
        '-filter_complex',
        filter,
        '-map',
        '[spec]',
        '-frames:v',
        '1',
        '-c:v',
        'png',
        '-threads',
        '1',
        '-f',
        'image2pipe',
        'pipe:1',
      ],
      { encoding: 'buffer', maxBuffer: 5 * 1024 * 1024, timeout: 15000, windowsHide: true, signal },
    ),
  );
  if (stdout.length === 0) throw new Error('Spectrogram decoder returned no image');
  return new Uint8Array(stdout);
}
