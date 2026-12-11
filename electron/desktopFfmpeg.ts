import { accessSync, constants, statSync } from 'node:fs';
import path from 'node:path';

export function bundledFfmpegPath(resourcesPath: string, platform: NodeJS.Platform): string | null {
  if (platform === 'darwin') return path.posix.join(resourcesPath, '..', 'Helpers', 'ffmpeg');
  if (platform === 'win32') return path.win32.join(resourcesPath, 'ffmpeg', 'ffmpeg.exe');
  return null;
}

function isExecutable(file: string): boolean {
  try {
    if (!statSync(file).isFile()) return false;
    accessSync(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** Unpackaged dev only. An explicit JIEYU_DESKTOP_FFMPEG_PATH never falls through. */
function devFfmpegCandidates(): string[] {
  const name = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const fromPath = (process.env.PATH ?? '')
    .split(path.delimiter)
    .filter(Boolean)
    .map((dir) => path.join(dir, name));
  const common =
    process.platform === 'darwin' ? ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'] : [];
  return [...new Set([...fromPath, ...common])];
}

export function resolveDesktopFfmpeg(packagedResources?: string): string | null {
  const bundled =
    packagedResources === undefined ? null : bundledFfmpegPath(packagedResources, process.platform);
  if (bundled !== null && isExecutable(bundled)) return bundled;
  const configured = process.env.JIEYU_DESKTOP_FFMPEG_PATH;
  if (configured !== undefined)
    return path.isAbsolute(configured) && isExecutable(configured) ? configured : null;
  if (packagedResources !== undefined) return null;
  return devFfmpegCandidates().find(isExecutable) ?? null;
}

/** Use the signed sibling in packaged builds, or the sibling of the chosen development tool. */
export function resolveDesktopFfprobe(ffmpeg: string | null): string | null {
  if (ffmpeg === null) return null;
  const candidate = path.join(
    path.dirname(ffmpeg),
    process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe',
  );
  return isExecutable(candidate) ? candidate : null;
}
