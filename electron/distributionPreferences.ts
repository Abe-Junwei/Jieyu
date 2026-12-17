import { safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { createHmac, randomBytes } from 'node:crypto';
import type { BasemapSummary, PlaceSearchSummary } from '../src/desktop/projectReadHost';
import { secretStoreRefusal } from '../src/desktop/skeleton/desktopSecurity';
import { osmTemplate, validateBasemap, validatePlaceSearchConfig } from './distributionService';

const basemapKey = randomBytes(32);
export function basemapPreferences(userData: string, defaultOsm = false) {
  return distributionPreferences(
    userData,
    'basemap',
    validateBasemap,
    (config): BasemapSummary => ({
      provider: config.provider,
      host: new URL(config.provider === 'osm' ? osmTemplate : config.template).host,
      ...(config.provider === 'xyz' ? { attribution: config.attribution } : {}),
      key: createHmac('sha256', basemapKey).update(JSON.stringify(config)).digest('hex'),
    }),
    defaultOsm ? { provider: 'osm' } : null,
  );
}

export function placeSearchPreferences(userData: string) {
  return distributionPreferences(
    userData,
    'place-search',
    validatePlaceSearchConfig,
    (config): PlaceSearchSummary =>
      config.provider === 'locationiq' ? { provider: 'locationiq' } : config,
  );
}

function distributionPreferences<Config, Summary extends object>(
  userData: string,
  name: 'place-search' | 'basemap',
  validate: (raw: unknown) => Config,
  describe: (config: Config) => Summary,
  fallback: Config | null = null,
) {
  const folder = path.join(userData, 'preferences');
  const file = path.join(folder, `${name}.bin`);
  let temporaryConfig: Config | null = null;
  let storedConfig: Config | null | undefined;
  let revision = 0;
  const storageRefusal = async () =>
    secretStoreRefusal(
      await safeStorage.isAsyncEncryptionAvailable(),
      process.platform === 'linux' ? safeStorage.getSelectedStorageBackend() : null,
      false,
    );
  const read = async (): Promise<Config | null> => {
    if (temporaryConfig) return temporaryConfig;
    if (storedConfig !== undefined) return storedConfig;
    const version = revision;
    try {
      if (!fs.existsSync(file)) return (storedConfig = fallback);
      if (await storageRefusal()) return null;
      const { result } = await safeStorage.decryptStringAsync(fs.readFileSync(file));
      if (version !== revision) return read();
      return (storedConfig = validate(JSON.parse(result)));
    } catch {
      return null;
    }
  };
  const summarize = (config: Config | null): (Summary & { sessionOnly?: true }) | null => {
    if (!config) return null;
    const publicConfig = describe(config);
    return config === temporaryConfig ? { ...publicConfig, sessionOnly: true } : publicConfig;
  };
  return {
    read,
    summarize,
    async summary() {
      return summarize(await read());
    },
    async save(raw: unknown) {
      if (raw === null) {
        fs.rmSync(file, { force: true });
        revision++;
        temporaryConfig = null;
        storedConfig = fallback;
        return summarize(fallback);
      }
      const config = validate(raw);
      const version = ++revision;
      const encrypted = await storageRefusal()
        .then((refusal) =>
          refusal ? null : safeStorage.encryptStringAsync(JSON.stringify(config)),
        )
        .catch(() => null);
      if (version !== revision) throw Error('distribution settings changed');
      if (!encrypted) {
        temporaryConfig = config;
        return summarize(config);
      }
      fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
      const temporary = fs.mkdtempSync(path.join(folder, `.${name}-`));
      try {
        const staged = path.join(temporary, 'preferences.bin');
        fs.writeFileSync(staged, encrypted, { mode: 0o600 });
        fs.renameSync(staged, file);
        temporaryConfig = null;
        storedConfig = config;
      } finally {
        fs.rmSync(temporary, { recursive: true, force: true });
      }
      return summarize(config);
    },
  };
}
