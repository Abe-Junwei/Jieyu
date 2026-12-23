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
import { openDesktopSession, requireDesktopSession, resetDesktopSessions } from './projectSession';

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
    // This matrix covers unqualified media; accepted recording registrations are ready in format 41.
    requireDesktopSession(session.sessionId)
      .db.prepare('UPDATE project_assets SET media_qualification_status=NULL WHERE media_id=?')
      .run(media.id);
    const url = new URL(desktopMediaPlayUrl(session.sessionId, media.id, hasDecoder).url);
    expect(url.searchParams.has('precomputed-waveform')).toBe(peaks);
    expect(url.searchParams.get('overview-duration')).toBe(peaks ? String(duration) : null);
    expect(resolveDesktopMedia(url.pathname.slice(1))).toBe(file);
    expect(desktopWaveformDuration(url.pathname.slice(1))).toBe(peaks ? duration : null);
  },
);

it('grants short qualified imports the existing waveform and PCM capability', () => {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-qualified-url-'));
  roots.push(folder);
  writeFileSync(join(folder, 'video.mp4'), '');
  const { sessionId } = openDesktopSession(folder, [folder]);
  bindDesktopMediaSession(sessionId);
  const media = callDesktopSession(sessionId, 'media.create', {
    relpath: 'video.mp4',
    sha256: 'aa',
    duration: 1,
  }) as { id: string };
  const db = requireDesktopSession(sessionId).db;
  db.prepare("UPDATE project_assets SET media_qualification_status='ready' WHERE media_id=?").run(
    media.id,
  );
  const url = new URL(desktopMediaPlayUrl(sessionId, media.id, true).url);
  expect(url.searchParams.get('precomputed-waveform')).toBe('1');
  expect(desktopWaveformDuration(url.pathname.slice(1))).toBe(1);
  const unavailable = new URL(desktopMediaPlayUrl(sessionId, media.id, false).url);
  expect(unavailable.searchParams.has('precomputed-waveform')).toBe(false);
  expect(desktopWaveformDuration(unavailable.pathname.slice(1))).toBeNull();
});
