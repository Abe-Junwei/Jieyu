import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { expect, it, vi } from 'vitest';
import { basemapPreferences, placeSearchPreferences } from './distributionPreferences';
vi.mock('electron', () => ({
  safeStorage: {
    isAsyncEncryptionAvailable: async () => true,
    getSelectedStorageBackend: () => 'test',
    encryptStringAsync: async (raw: string) => Buffer.from(raw),
    decryptStringAsync: async (raw: Buffer) => ({ result: raw.toString() }),
  },
}));
it('uses OSM without a write, reopens XYZ, resets, and never replaces unreadable preferences', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jieyu-map-test-'));
  try {
    const file = path.join(dir, 'preferences', 'basemap.bin');
    expect(await basemapPreferences(dir).read()).toBeNull();
    expect(await placeSearchPreferences(dir).read()).toBeNull();
    const prefs = basemapPreferences(dir, true);
    const initial = await prefs.summary();
    expect(initial).toMatchObject({ provider: 'osm', host: 'tile.openstreetmap.org' });
    expect(fs.existsSync(file)).toBe(false);
    const xyz = {
      provider: 'xyz',
      template: 'https://tiles.example.test/{z}/{x}/{y}.png',
      attribution: 'Example',
    };
    const saved = await prefs.save(xyz);
    expect(saved?.key).not.toEqual(initial?.key);
    expect(saved).not.toHaveProperty('template');
    const reopened = basemapPreferences(dir, true);
    expect(await reopened.read()).toEqual(xyz);
    expect(await reopened.summary()).toEqual(saved);
    expect(await reopened.save(null)).toEqual(initial);
    expect(await basemapPreferences(dir, true).summary()).toEqual(initial);
    fs.writeFileSync(file, 'unreadable');
    expect(await basemapPreferences(dir, true).read()).toBeNull();
    expect(fs.readFileSync(file, 'utf8')).toEqual('unreadable');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
