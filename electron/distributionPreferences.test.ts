import fs from 'node:fs';
import { runDesktopCli } from '../src/desktop/cli/runCli';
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
    const switched = await reopened.save({ provider: 'osm' });
    expect(switched).toMatchObject({ provider: 'osm', savedXyzHost: 'tiles.example.test' });
    expect(JSON.stringify(switched)).not.toContain(xyz.template);
    const again = basemapPreferences(dir, true);
    expect(await again.summary()).toEqual(switched);
    expect(await again.save({ provider: 'saved-xyz' })).toEqual(saved);
    expect(await basemapPreferences(dir, true).read()).toEqual(xyz);
    expect(await reopened.save(null)).toEqual(initial);
    await expect(basemapPreferences(dir, true).save({ provider: 'saved-xyz' })).rejects.toThrow();
    expect(await basemapPreferences(dir, true).summary()).toEqual(initial);
    fs.writeFileSync(file, 'unreadable');
    expect(await basemapPreferences(dir, true).read()).toBeNull();
    expect(fs.readFileSync(file, 'utf8')).toEqual('unreadable');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

it('projects only provider types from reopened device preferences and ignores unreadable data', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jieyu-map-cli-'));
  try {
    const config = {
      version: '1',
      userData: dir,
      logs: '',
      systemLocale: 'en-US',
      readMap: async (command: 'map.basemapSummary' | 'map.providerSummary') =>
        command === 'map.basemapSummary'
          ? basemapPreferences(dir, true).summary()
          : placeSearchPreferences(dir).summary(),
    };
    const check = async (command: string, provider: string | null) => {
      const response = await runDesktopCli([command, '--device', '--json'], config);
      expect(response.exitCode).toBe(0);
      expect(response.stderr).toBe('');
      expect(JSON.parse(response.stdout)).toEqual({
        schemaVersion: 1,
        command,
        items: [{ provider }],
      });
    };
    await basemapPreferences(dir, true).save({
      provider: 'xyz',
      template: 'https://tiles.example.test/{z}/{x}/{y}?key=synthetic',
      attribution: 'Synthetic',
    });
    await check('map.basemapSummary', 'xyz');
    for (const setting of [
      { provider: 'locationiq', token: 'pk.synthetic' },
      { provider: 'nominatim', endpoint: 'https://places.example.test/search' },
    ]) {
      await placeSearchPreferences(dir).save(setting);
      await check('map.providerSummary', setting.provider);
    }
    for (const [stem, command] of [
      ['place-search', 'map.providerSummary'],
      ['basemap', 'map.basemapSummary'],
    ] as const) {
      const file = path.join(dir, 'preferences', stem + '.bin');
      fs.writeFileSync(file, 'unreadable');
      await check(command, null);
      expect(fs.readFileSync(file, 'utf8')).toBe('unreadable');
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
