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

export function resolveDesktopFfmpeg(packagedResources?: string): string | null {
  const bundled =
    packagedResources === undefined ? null : bundledFfmpegPath(packagedResources, process.platform);
  if (bundled !== null && isExecutable(bundled)) return bundled;
  const configured = process.env.JIEYU_DESKTOP_FFMPEG_PATH;
  return configured !== undefined && path.isAbsolute(configured) && isExecutable(configured)
    ? configured
    : null;
}
