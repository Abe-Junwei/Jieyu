import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { fixture, tempFolder } from './historyCoverage.fixture';
import { readEffect } from './historyCoverage.queries';
import type { VerifyCoverageEffect } from './historyCoverage.cases';
import { grantExchangePath, consumeExchangePath } from '../../desktop/exchangePathGrant';
import { importDesktopJyt, importDesktopJym } from './projectExchange';
import { openProject } from './openProject';

function target(ext: 'jym' | 'jyt') {
  const f = fixture(),
    file = join(tempFolder('export-'), 'copy.' + ext);
  const grantId = grantExchangePath(f.sessionId, file, 'export');
  function check(count: number) {
    const folder = tempFolder('readback-');
    (ext === 'jym' ? importDesktopJym : importDesktopJyt)(folder, readFileSync(file));
    const copy = openProject(folder);
    try {
      expect(copy.db.prepare('SELECT id FROM manuscripts').all()).toHaveLength(count);
      expect(copy.db.prepare('SELECT id FROM units WHERE id=?').get(f.a.unit.id)).toBeDefined();
    } finally {
      copy.close();
    }
  }
  return { f, file, grantId, check };
}
export const coverageScenarios = {
  'exchange.releaseImport|roles|desktop:call': (verify) => {
    const f = fixture(),
      file = join(f.folder, 'selection.txt');
    writeFileSync(file, 'unchanged');
    const grantId = grantExchangePath(f.sessionId, file, 'import'),
      rolesGrantId = grantExchangePath(f.sessionId, file, 'import-roles');
    expect(verify(readEffect(f, { grantId, rolesGrantId }))).toEqual({ released: true });
    expect(() => f.call('exchange.importFile', { grantId })).toThrow('not granted');
    expect(() => consumeExchangePath(f.sessionId, rolesGrantId, 'import-roles')).toThrow(
      'not granted',
    );
    expect(readFileSync(file, 'utf8')).toBe('unchanged');
  },
  'exchange.exportJyt|project|desktop:call': (verify) => {
    const { f, grantId, file, check } = target('jyt');
    expect(verify(readEffect(f, { grantId }))).toEqual({ file });
    expect(() => f.call('exchange.exportJyt', { grantId })).toThrow('not granted');
    check(3);
  },
  'exchange.exportJym|project|desktop:call': (verify) => {
    const { f, grantId, file, check } = target('jym');
    expect(verify(readEffect(f, { grantId }))).toEqual({ file });
    expect(() => f.call('exchange.exportJym', { grantId })).toThrow('not granted');
    check(3);
  },
  'exchange.exportManuscript|single|desktop:call': (verify) => {
    const { f, grantId, file, check } = target('jyt');
    const input = { grantId, manuscriptId: f.a.scope.slice(11) };
    expect(verify(readEffect(f, input))).toEqual({ file });
    expect(() => f.call('exchange.exportManuscript', input)).toThrow('not granted');
    check(1);
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
it('consumes refused export grants without overwriting project audio', () => {
  const f = fixture(),
    file = join(f.folder, 'audio.wav');
  const grantId = grantExchangePath(f.sessionId, file, 'export');
  expect(() => f.call('exchange.exportJyt', { grantId })).toThrow();
  expect(() => f.call('exchange.exportJyt', { grantId })).toThrow('not granted');
  expect(readFileSync(file)).toHaveLength(0);
});
