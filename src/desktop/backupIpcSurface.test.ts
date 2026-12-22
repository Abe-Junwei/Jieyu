import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('exposes restore only through project center in Electron and preload', () => {
  const source = (file: string) => readFileSync(join(process.cwd(), 'electron', file), 'utf8');
  const main = source('main.ts') + source('projectCentersIpc.ts');
  const preload = source('preload.ts');
  for (const text of [main, preload]) {
    expect(text).toContain('desktop:project-center');
    expect(text).toContain('desktop:source-alignment-complete-with-backup');
    for (const channel of [
      'list-backups',
      'restore-backup',
      'list-source-alignment-backups',
      'restore-source-alignment-backup',
      'open-restored-backup',
    ]) {
      expect(text).not.toContain('desktop:' + channel);
    }
  }
});
