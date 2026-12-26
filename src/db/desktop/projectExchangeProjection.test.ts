// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, expect, it } from 'vitest';
import { openConfiguredFixture } from '../../test/desktopConfiguredFixture';
import { openProject } from './openProject';
import { assetBytesHash } from './projectAssetFiles';
import {
  exportDesktopJym,
  exportDesktopJyt,
  exportDesktopManuscriptJyt,
  importDesktopJym,
  importDesktopJyt,
} from './projectExchange';
import { EXCHANGE_TABLES } from './projectExchangeProjection';
import { projectTableNames } from './projectExchangePayload';

const roots: string[] = [];
function folder() {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-exchange-naming-'));
  roots.push(root);
  return root;
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

type Data = { tables: Record<string, Record<string, unknown>[]> };
const dataPath = 'data/project.json';
function unpack(bytes: Uint8Array): Data {
  return JSON.parse(strFromU8(unzipSync(bytes)[dataPath]!));
}

it('reserves an empty table for unreviewed data in exchanges, while backups keep its records', () => {
  const dir = folder();
  const source = openConfiguredFixture(dir);
  try {
    const { db } = source;
    expect(projectTableNames(db)).toEqual(
      [
        ...EXCHANGE_TABLES,
        'diagnostic_deliveries',
        'text_save_receipts',
        'naming_presets',
        'naming_prefixes',
      ].sort(),
    );
    db.exec(
      "CREATE TABLE future_rules(label TEXT); INSERT INTO future_rules VALUES ('PRIVATE_RULE')",
    );
    expect(unpack(exportDesktopJyt(db)).tables.future_rules).toEqual([]);
    expect(unpack(exportDesktopJym(db, dir)).tables.future_rules).toEqual([]);
    expect(unpack(exportDesktopJym(db, dir, 'backup')).tables.future_rules).toEqual([
      { label: 'PRIVATE_RULE' },
    ]);
  } finally {
    source.close();
  }
});

it('retains the asset name and media reference across exchange and legacy restore, with local receipts only in backups', () => {
  const dir = folder();
  const source = openConfiguredFixture(dir);
  const body = Buffer.from('RIFF0000WAVEfmt synthetic');
  const relpath = 'managed.wav';
  writeFileSync(join(dir, relpath), body);
  try {
    const { db } = source;
    const media = source.media.create({ relpath, sha256: assetBytesHash(body), duration: 2 });
    const manuscript = source.manuscripts.create({ title: { und: 'Story' }, mediaId: media.id });
    const layer = source.layers.create({
      manuscriptId: manuscript.id,
      key: 'tx',
      name: { und: 'Text' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    });
    const unit = source.units.create({ layerId: layer.id, startMs: 0, endMs: 1, text: 'story' });
    db.prepare("UPDATE media SET filename='PRIVATE_SOURCE.wav' WHERE id=?").run(media.id);
    db.prepare("UPDATE project_assets SET display_name='current.WaV' WHERE media_id=?").run(
      media.id,
    );
    db.prepare("INSERT INTO text_save_receipts VALUES ('PRIVATE_TEXT',?,?,?,'t')").run(
      'a'.repeat(64),
      unit.id,
      layer.id,
    );
    db.prepare(
      `INSERT INTO edit_receipts
      SELECT 'PRIVATE_IMPORT','assets.import',?,id,?,'{"name":"PRIVATE_RESULT"}','t' FROM project`,
    ).run('b'.repeat(64), manuscript.id);
    const backup = exportDesktopJym(db, dir, 'backup');
    const original = unpack(backup);
    for (const [kind, bytes] of [
      ['jym', exportDesktopJym(db, dir)],
      ['jyt', exportDesktopJyt(db)],
      ['selected', exportDesktopManuscriptJyt(db, [manuscript.id])],
      ['backup', backup],
    ] as const) {
      const data = unpack(bytes);
      const isBackup = kind === 'backup';
      expect(data.tables.media).toMatchObject([{ id: media.id, filename: 'media.wav' }]);
      expect(data.tables.project_assets).toMatchObject([
        { display_name: isBackup ? 'current.WaV' : 'current.wav', media_id: media.id },
      ]);
      expect(JSON.stringify(data)).not.toContain('PRIVATE_SOURCE');
      if (!isBackup) expect(JSON.stringify(data)).not.toContain('PRIVATE_');
      // Simulate a previous producer with independent media labels and local operation results.
      data.tables.media![0]!.filename = 'PRIVATE_LEGACY.wav';
      data.tables.edit_receipts = original.tables.edit_receipts!;
      data.tables.text_save_receipts = original.tables.text_save_receipts!;
      const files = unzipSync(bytes);
      files[dataPath] = strToU8(JSON.stringify(data));
      const legacy = zipSync(files);
      const destination = folder();
      if (kind === 'jym' || isBackup) {
        importDesktopJym(destination, legacy, isBackup ? {} : undefined);
        expect(readFileSync(join(destination, relpath))).toEqual(body);
      } else importDesktopJyt(destination, legacy);
      const reopened = openProject(destination);
      try {
        const restored = reopened.db;
        expect(
          restored
            .prepare(
              `SELECT m.filename,a.display_name,t.id FROM manuscripts t
          JOIN project_assets a ON t.asset_id=a.id JOIN media m ON m.id=a.media_id WHERE m.id=?`,
            )
            .get(media.id),
        ).toEqual({
          id: manuscript.id,
          display_name: isBackup ? 'current.WaV' : 'current.wav',
          filename: 'media.wav',
        });
        for (const table of ['edit_receipts', 'text_save_receipts'])
          expect(
            restored
              .prepare(`SELECT operation_id FROM ${table} WHERE operation_id LIKE 'PRIVATE_%'`)
              .all(),
          ).toHaveLength(isBackup ? 1 : 0);
        expect(restored.pragma('foreign_key_check')).toEqual([]);
      } finally {
        reopened.close();
      }
    }
    expect(db.prepare('SELECT filename FROM media').get()).toEqual({
      filename: 'PRIVATE_SOURCE.wav',
    });
  } finally {
    source.close();
  }
}, 15_000);
