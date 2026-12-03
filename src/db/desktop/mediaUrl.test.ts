import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import {
  bindDesktopMediaSession,
  desktopWaveformDuration,
  resetDesktopMediaGrants,
  resolveDesktopMedia,
} from '../../desktop/skeleton/desktopMediaGrant';
import { callDesktopSession } from './desktopCall';
import { desktopMediaPlayUrl } from './mediaUrl';
import { openDesktopSession, resetDesktopSessions } from './projectSession';

const roots: string[] = [];
afterEach(() => {
  resetDesktopSessions();
  resetDesktopMediaGrants();
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots.length = 0;
});

it.each([
  [120, true, false],
  [120.01, true, true],
  [3600, true, true],
  [3600.01, true, false],
  [3601, true, false],
  [7200, true, false],
  [121, false, false],
  [3601, false, false],
] as const)(
  'routes duration %s with decoder %s to supported peak mode %s',
  (duration, hasDecoder, peaks) => {
    const folder = mkdtempSync(join(tmpdir(), 'jieyu-media-url-'));
    roots.push(folder);
    const file = join(folder, 'audio.wav');
    writeFileSync(file, '');
    const session = openDesktopSession(folder, [folder]);
    bindDesktopMediaSession(session.sessionId);
    const media = callDesktopSession(session.sessionId, 'media.create', {
      relpath: 'audio.wav',
      sha256: 'aa',
      duration,
    }) as { id: string };
    const url = new URL(desktopMediaPlayUrl(session.sessionId, media.id, hasDecoder).url);
    expect(url.searchParams.has('precomputed-waveform')).toBe(peaks);
    expect(resolveDesktopMedia(url.pathname.slice(1))).toBe(file);
    expect(desktopWaveformDuration(url.pathname.slice(1))).toBe(peaks ? duration : null);
  },
);
