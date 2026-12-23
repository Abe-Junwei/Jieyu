import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';

const run = promisify(execFile);
const maxFrames = 180_000;
const deadline = 120_000;
const common = ['-v', 'error', '-protocol_whitelist', 'file,pipe'];
type Frame = { best_effort_timestamp_time?: string; duration_time?: string };
type Stream = {
  codec_name: string;
  codec_type: string;
  channels?: number;
  color_transfer?: string;
};
// Keep the availability check and the actual encoder choices in sync.
export function proxyRoutes(
  video: Pick<Stream, 'codec_name' | 'color_transfer'>,
  platform = process.platform,
) {
  const remux = video.codec_name === 'h264' || video.codec_name === 'hevc';
  const transcode =
    (remux || video.codec_name === 'prores') &&
    platform === 'darwin' &&
    !['arib-std-b67', 'smpte2084'].includes(video.color_transfer ?? '');
  return { remux, transcode };
}

export type ProxyTimeline = Awaited<ReturnType<typeof proxyTimeline>>;

async function readProbe<T>(
  probe: string,
  file: string,
  signal: AbortSignal,
  args: string[],
  full = false,
): Promise<T> {
  const result = await run(probe, [...common, ...args, '-of', 'json', '-i', file], {
    timeout: full ? deadline : 15_000,
    maxBuffer: full ? 20 * 1024 * 1024 : 256 * 1024,
    windowsHide: true,
    signal,
  });
  if (result.stderr.trim()) throw new Error('video decoding failed');
  return JSON.parse(result.stdout) as T;
}

export async function proxyStreamInfo(
  probe: string,
  file: string,
  signal: AbortSignal,
  allowRaw = false,
) {
  const facts = await readProbe<{
    streams: Stream[];
    format: { format_name: string; start_time?: string; duration?: string };
  }>(probe, file, signal, ['-show_streams', '-show_format']);

  const video = facts.streams.filter((s) => s.codec_type === 'video');
  const audio = facts.streams.filter((s) => s.codec_type === 'audio');
  if (
    video.length !== 1 ||
    audio.length > 8 ||
    !['h264', 'hevc', 'prores', ...(allowRaw ? ['prores_raw'] : [])].includes(
      video[0]!.codec_name,
    ) ||
    audio.some((s) => !s.channels || !/^(aac|pcm_[su](16|24|32)(le|be))$/.test(s.codec_name)) ||
    !/^(mov|matroska)(,|$)/.test(facts.format.format_name)
  )
    throw new Error('video format not verified');
  const origin = Number(facts.format.start_time ?? 0);
  const duration = Number(facts.format.duration);
  if (!(duration > 0 && duration <= 3600)) throw new Error('video duration not verified');
  return { origin, duration, audio, video: video[0]!, routes: proxyRoutes(video[0]!) };
}

export async function proxyTimeline(probe: string, file: string, signal: AbortSignal) {
  const { origin, duration, audio, video } = await proxyStreamInfo(probe, file, signal);
  const { frames } = await readProbe<{ frames: Frame[] }>(
    probe,
    file,
    signal,
    [
      '-select_streams',
      'V:0',
      '-show_frames',
      '-show_entries',
      'frame=best_effort_timestamp_time,duration_time',
    ],
    true,
  );
  if (!frames.length || frames.length > maxFrames) throw new Error('video frames not verified');
  const times = frames.map((frame) => Number(frame.best_effort_timestamp_time) - origin);
  const lastDuration = Number(frames.at(-1)!.duration_time);
  if (
    !(lastDuration > 0) ||
    times.some(
      (time, i) => !(time >= 0) || !Number.isFinite(time) || (i > 0 && time <= times[i - 1]!),
    )
  )
    throw new Error('video timestamps not verified');
  return { times, end: times.at(-1)! + lastDuration, duration, audio, video };
}

export function sameVideoTimeline(source: ProxyTimeline, output: ProxyTimeline) {
  return (
    source.times.length === output.times.length &&
    source.times.every((time, i) => Math.abs(time - output.times[i]!) <= 0.0005) &&
    Math.abs(source.end - output.end) <= 0.002 &&
    source.audio.length === output.audio.length &&
    source.audio.every((track, i) => track.channels === output.audio[i]!.channels)
  );
}

export function convertProxy(
  ffmpeg: string,
  source: string,
  output: string,
  codecs: string[],
  signal: AbortSignal,
  progress: (seconds: number) => void,
) {
  const job = run(
    ffmpeg,
    [
      '-nostdin',
      ...common,
      '-xerror',
      '-y',
      '-copyts',
      '-start_at_zero',
      '-i',
      source,
      '-map',
      '0:V:0',
      '-map',
      '0:a?',
      ...codecs,
      '-progress',
      'pipe:1',
      '-movflags',
      '+faststart',
      '-avoid_negative_ts',
      'disabled',
      output,
    ],
    { timeout: deadline, maxBuffer: 1024 * 1024, windowsHide: true, signal },
  );
  job.child.stdout?.on('data', (chunk: Buffer) => {
    const value = /out_time_us=(\d+)\r?\n/.exec(String(chunk))?.[1];
    if (value !== undefined) progress(Number(value) / 1_000_000);
  });
  return job;
}

async function audioEvidence(ffmpeg: string, file: string, track: number, signal: AbortSignal) {
  const job = run(
    ffmpeg,
    [
      '-nostdin',
      ...common,
      '-xerror',
      '-copyts',
      '-start_at_zero',
      '-i',
      file,
      '-map',
      `0:a:${track}`,
      '-af',
      'aresample=8000:async=1:first_pts=0',
      '-c:a',
      'pcm_s16le',
      '-f',
      's16le',
      '-',
    ],
    {
      timeout: deadline,
      maxBuffer: 128 * 1024 * 1024,
      encoding: 'buffer',
      windowsHide: true,
      signal,
    },
  );
  const { stdout } = await job;
  return stdout;
}

function audibleEdges(pcm: Buffer, channels: number) {
  const stride = channels * 2;
  const first: number[] = Array(channels).fill(-1);
  const last = first.slice();
  for (let offset = 0; offset + stride <= pcm.length; offset += stride) {
    const ms = Math.floor(offset / stride / 8);
    for (let ch = 0; ch < channels; ch += 1) {
      if (Math.abs(pcm.readInt16LE(offset + ch * 2)) < 512) continue;
      if (first[ch]! < 0) first[ch] = ms;
      last[ch] = ms;
    }
  }
  return { edges: [...first, ...last], milliseconds: pcm.length / stride / 8 };
}

export function sameSignalWindows(original: Buffer, derived: Buffer, channels: number) {
  const stride = channels * 2;
  const count = Math.floor(Math.min(original.length, derived.length) / stride);
  for (let ch = 0; ch < channels; ch += 1) {
    for (let window = 0; window < 8; window += 1) {
      const start = Math.floor((window * count) / 8);
      const end = Math.floor(((window + 1) * count) / 8);
      let aEnergy = 0,
        bEnergy = 0,
        correlation = 0;
      for (let i = start; i < end; i += 4) {
        const offset = i * stride + ch * 2;
        const a = original.readInt16LE(offset),
          b = derived.readInt16LE(offset);
        aEnergy += a * a;
        bEnergy += b * b;
        correlation += a * b;
      }
      if (Math.max(aEnergy, bEnergy) <= ((end - start) * 64 * 64) / 4) continue;
      if (correlation <= 0 || correlation < 0.95 * Math.sqrt(aEnergy * bEnergy)) return false;
    }
  }
  return true;
}

export async function sameProxyAudio(
  ffmpeg: string,
  source: string,
  output: string,
  timeline: ProxyTimeline,
  copy: boolean,
  signal: AbortSignal,
) {
  for (const [i, track] of timeline.audio.entries()) {
    const original = await audioEvidence(ffmpeg, source, i, signal);
    const derived = await audioEvidence(ffmpeg, output, i, signal);
    if (copy) {
      const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
      if (digest(original) !== digest(derived)) return false;
      continue;
    }
    const a = audibleEdges(original, track.channels!),
      b = audibleEdges(derived, track.channels!);
    // AAC changes individual quiet samples; permit edge jitter only when the decoded signals still align.
    const edgeError = Math.max(
      ...a.edges.map((edge, j) =>
        edge < 0 || b.edges[j]! < 0
          ? edge === b.edges[j]
            ? 0
            : Infinity
          : Math.abs(edge - b.edges[j]!),
      ),
    );
    if (
      Math.abs(a.milliseconds - b.milliseconds) > 24 ||
      edgeError > 12 ||
      (edgeError > 2 && !sameSignalWindows(original, derived, track.channels!))
    )
      return false;
  }
  return true;
}
