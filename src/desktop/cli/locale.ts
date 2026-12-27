import { readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Locale } from '../../i18n';

const name = 'cli-locale';
function valid(value: unknown): value is Locale {
  return value === 'zh-CN' || value === 'en-US';
}
export function rememberCliLocale(dir: string, value: unknown) {
  if (!valid(value)) return;
  const temp = join(dir, name + '.' + randomUUID());
  try {
    writeFileSync(temp, value, { mode: 0o600, flag: 'wx' });
    renameSync(temp, join(dir, name));
  } catch {
    // Optional preference sync must not interrupt a language change.
    try {
      rmSync(temp, { force: true });
    } catch {
      /* fallback to last preference */
    }
  }
}
export function cliLocale(dir: string, system: string): Locale {
  try {
    const value = readFileSync(join(dir, name), 'utf8');
    if (valid(value)) return value;
  } catch {
    /* First launch has no persisted preference. */
  }
  return /^en(?:[-_]|$)/i.test(system) ? 'en-US' : 'zh-CN';
}
