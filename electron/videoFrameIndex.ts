import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { watchMediaCommand } from './projectMedia';

const run = promisify(execFile);
const MAX_FRAMES = 180_000;

/** Produce presentation times rather than assuming a constant frame rate or packet order. */
export async function readVideoFrameIndex(
  probe: string | null,
  file: string,
  signal: AbortSignal,
): Promise<number[] | null> {
  if (probe === null) return null;
  try {
    const { stdout, stderr } = await watchMediaCommand(
      run(
        probe,
        [
          '-v',
          'error',
          '-protocol_whitelist',
          'file,pipe',
          '-select_streams',
          'V:0',
          '-show_frames',
          '-show_format',
          '-show_entries',
          'frame=best_effort_timestamp_time:format=start_time',
          '-of',
          'json',
          file,
        ],
        {
          signal,
          encoding: 'utf8',
          timeout: 30_000,
          maxBuffer: 16 * 1024 * 1024,
          windowsHide: true,
        },
      ),
    );
    if (stderr.trim()) return null;
    const { frames, format } = JSON.parse(stdout) as {
      frames?: { best_effort_timestamp_time?: string }[];
      format?: { start_time?: string };
    };
    if (!Array.isArray(frames) || frames.length === 0 || frames.length > MAX_FRAMES) return null;
    const origin = Number(format?.start_time ?? 0);
    // The renderer checks each used timestamp against the frame actually presented by Chromium.
    const times = frames.map((frame) => Number(frame.best_effort_timestamp_time) - origin);
    return times.every(
      (time, i) => Number.isFinite(time) && time >= 0 && (i === 0 || time > times[i - 1]!),
    )
      ? times
      : null;
  } catch {
    signal.throwIfAborted();
    return null;
  }
}
