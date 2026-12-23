import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { callDesktopFixture as call } from '../src/test/desktopLayerFixture';
import {
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from '../src/db/desktop/projectSession';
import { registerProjectAsset } from '../src/db/desktop/projectAssets';
import { sourceFor } from './videoProxyPlayback';

it('uses the selected video asset name and never falls back to another alias or the storage label', () => {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-proxy-label-'));
  try {
    const { sessionId } = openDesktopSession(folder, [folder]);
    const { db } = requireDesktopSession(sessionId);
    writeFileSync(join(folder, 'managed.mp4'), 'clip');
    const media = call(sessionId, 'media.create', {
      relpath: 'managed.mp4',
      filename: 'other.mp4',
      sha256: createHash('sha256').update('clip').digest('hex'),
      duration: 5,
    }) as { id: string };
    const assetId = registerProjectAsset(db, { kind: 'media', id: media.id }, 'chosen.mp4');
    db.prepare("UPDATE project_assets SET media_qualification_status='ready' WHERE id=?").run(
      assetId,
    );
    const manuscript = call(sessionId, 'manuscripts.create', {
      assetId,
      title: { und: 'Example' },
    }) as { id: string };
    const read = () => sourceFor(sessionId, manuscript.id).media.filename;
    expect(read()).toBe('chosen.mp4');
    db.prepare("UPDATE project_assets SET display_name='new.mp4' WHERE id=?").run(assetId);
    expect(read()).toBe('new.mp4');
    db.prepare("INSERT INTO asset_sensitivity(asset_id,category) VALUES(?,'identity')").run(
      assetId,
    );
    expect(read()).toBe('');
  } finally {
    resetDesktopSessions();
    rmSync(folder, { recursive: true, force: true });
  }
});
