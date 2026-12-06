import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);

/** Runtime stream facts, scoped by the existing media capability; no project-format fields. */
export async function inspectDesktopVideo(
  command: string | null,
  file: string,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  if (command === null) return { hasVideo: null };
  let banner: string;
  try {
    const result = await run(
      command,
      [
        '-nostdin',
        '-hide_banner',
        '-v',
        'info',
        '-protocol_whitelist',
        'file,pipe',
        '-i',
        file,
        '-map',
        '0:v:0',
        '-frames:v',
        '0',
        '-an',
        '-sn',
        '-dn',
        '-f',
        'null',
        '-',
      ],
      { encoding: 'utf8', timeout: 15000, maxBuffer: 128 * 1024, windowsHide: true, signal },
    );
    banner = result.stderr;
  } catch (error) {
    signal.throwIfAborted();
    banner = String((error as { stderr?: string }).stderr ?? '');
  }
  signal.throwIfAborted();
  // Only input streams count; null-output streams can drop the attached-picture disposition.
  const input = banner.split(/\r?\n(?:Stream mapping:|Output #)/, 1)[0] ?? '';
  const movingPicture = input
    .split(/\r?\n/)
    .some((line) => /Stream #\d+:\d+.*: Video:/.test(line) && !line.includes('(attached pic)'));
  return {
    hasVideo: movingPicture ? true : /Stream #\d+:\d+.*: Audio:/.test(input) ? false : null,
  };
}
