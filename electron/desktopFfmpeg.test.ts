import { mkdtempSync, mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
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

it('prefers an explicit executable path and rejects a relative or missing one', () => {
  vi.stubEnv('JIEYU_DESKTOP_FFMPEG_PATH', 'ffmpeg');
  expect(resolveDesktopFfmpeg()).toBeNull();
  vi.stubEnv('JIEYU_DESKTOP_FFMPEG_PATH', '/no/such/ffmpeg');
  expect(resolveDesktopFfmpeg()).toBeNull();
  vi.stubEnv('JIEYU_DESKTOP_FFMPEG_PATH', process.execPath);
  expect(resolveDesktopFfmpeg()).toBe(process.execPath);
  expect(resolveDesktopFfmpeg('/no/such/Jieyu.app/Contents/Resources')).toBe(process.execPath);
});

it('finds ffmpeg on PATH in unpackaged dev and ignores the host when packaged', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'jieyu-ffmpeg-'));
  try {
    const bin = path.join(root, 'bin');
    const name = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
    mkdirSync(bin);
    symlinkSync(process.execPath, path.join(bin, name));
    vi.stubEnv('JIEYU_DESKTOP_FFMPEG_PATH', undefined);
    vi.stubEnv('PATH', bin);
    expect(resolveDesktopFfmpeg()).toBe(path.join(bin, name));
    expect(resolveDesktopFfmpeg('/no/such/Jieyu.app/Contents/Resources')).toBeNull();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it('uses the packaged helper ahead of an explicit path', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'jieyu-ffmpeg-app-'));
  try {
    const resources = path.join(root, 'Resources');
    mkdirSync(resources);
    const helper = bundledFfmpegPath(resources, process.platform);
    vi.stubEnv('JIEYU_DESKTOP_FFMPEG_PATH', '/no/such/ffmpeg');
    if (helper === null) {
      expect(resolveDesktopFfmpeg(resources)).toBeNull();
      return;
    }
    mkdirSync(path.dirname(helper), { recursive: true });
    symlinkSync(process.execPath, helper);
    expect(resolveDesktopFfmpeg(resources)).toBe(helper);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
