import { afterEach, expect, it, vi } from 'vitest';
import { bundledFfmpegPath, resolveDesktopFfmpeg } from './desktopFfmpeg';

afterEach(() => vi.unstubAllEnvs());

it('resolves the installed paths for macOS and Windows', () => {
  expect(bundledFfmpegPath('/Applications/解语.app/Contents/Resources', 'darwin')).toBe(
    '/Applications/解语.app/Contents/Helpers/ffmpeg',
  );
  expect(bundledFfmpegPath('C:\\Program Files\\解语\\resources', 'win32')).toBe(
    'C:\\Program Files\\解语\\resources\\ffmpeg\\ffmpeg.exe',
  );
  expect(bundledFfmpegPath('/app/resources', 'linux')).toBeNull();
});

it('uses only an explicit, executable path as the manual fallback', () => {
  vi.stubEnv('JIEYU_DESKTOP_FFMPEG_PATH', undefined);
  expect(resolveDesktopFfmpeg()).toBeNull();
  vi.stubEnv('JIEYU_DESKTOP_FFMPEG_PATH', 'ffmpeg');
  expect(resolveDesktopFfmpeg()).toBeNull();
  vi.stubEnv('JIEYU_DESKTOP_FFMPEG_PATH', process.execPath);
  expect(resolveDesktopFfmpeg()).toBe(process.execPath);
});
