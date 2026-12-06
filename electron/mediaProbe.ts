import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
export type DesktopMediaProbe =
  | { status: 'ready'; durationSec: number }
  | { status: 'no-audio' | 'unsupported-or-damaged' | 'unknown-duration' | 'unavailable' };

/** Decode a bounded sample; a filename or container header alone cannot qualify audio. */
export async function probeDesktopMedia(
  command: string | null,
  file: string,
  signal: AbortSignal,
): Promise<DesktopMediaProbe> {
  signal.throwIfAborted();
  if (command === null) return { status: 'unavailable' };
  try {
    const { stdout, stderr } = await run(
      command,
      [
        '-nostdin',
        '-hide_banner',
        '-v',
        'info',
        '-xerror',
        '-protocol_whitelist',
        'file,pipe',
        '-format_whitelist',
        'wav,mp3,mov,aac,flac,ogg,aiff,caf',
        '-i',
        file,
        '-map',
        '0:a:0',
        '-vn',
        '-sn',
        '-dn',
        '-t',
        '1',
        '-ac',
        '1',
        '-ar',
        '16000',
        '-f',
        's16le',
        'pipe:1',
      ],
      { encoding: 'buffer', maxBuffer: 128 * 1024, timeout: 15_000, windowsHide: true, signal },
    );
    signal.throwIfAborted();
    if (stdout.length === 0 || stdout.length % 2 !== 0) return { status: 'unsupported-or-damaged' };
    // FFmpeg is pinned; keep its bounded metadata parser covered by real-binary probes.
    const duration = /Duration: (\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(stderr.toString());
    const seconds = duration
      ? Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3])
      : NaN;
    return Number.isFinite(seconds) && seconds > 0
      ? { status: 'ready', durationSec: seconds }
      : { status: 'unknown-duration' };
  } catch (error) {
    signal.throwIfAborted();
    const failure = error as NodeJS.ErrnoException & { stderr?: Buffer; killed?: boolean };
    if (
      failure.code === 'ENOENT' ||
      failure.code === 'EACCES' ||
      failure.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ||
      failure.killed
    )
      return { status: 'unavailable' };
    return {
      status: /Stream map .* matches no streams/.test(failure.stderr?.toString() ?? '')
        ? 'no-audio'
        : 'unsupported-or-damaged',
    };
  }
}
