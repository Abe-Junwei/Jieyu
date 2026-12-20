import { transcriptionRole } from './__tests__/historyFixtures';
import { annotationFixtureFields } from '../../test/desktopAnnotationFixture';
import { captureCoverage } from './historyCoverage.cases';
import { manuscriptScope } from './sessionHistory';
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
const annotation = `<?xml version="1.0" encoding="UTF-8"?>
<ANNOTATION_DOCUMENT>
  <HEADER MEDIA_FILE="" TIME_UNITS="milliseconds">
    <MEDIA_DESCRIPTOR MEDIA_URL="test.wav" MIME_TYPE="audio/x-wav" />
    <PROPERTY NAME="jieyu:layer-meta:transcription">{"role":"transcription"}</PROPERTY>
  </HEADER>
  <TIME_ORDER>
    <TIME_SLOT TIME_SLOT_ID="ts1" TIME_VALUE="0" />
    <TIME_SLOT TIME_SLOT_ID="ts2" TIME_VALUE="1000" />
  </TIME_ORDER>
  <TIER TIER_ID="transcription" LINGUISTIC_TYPE_REF="default-lt">
    <ANNOTATION>
      <ALIGNABLE_ANNOTATION ANNOTATION_ID="a1" TIME_SLOT_REF1="ts1" TIME_SLOT_REF2="ts2">
        <ANNOTATION_VALUE>kept sentence</ANNOTATION_VALUE>
      </ALIGNABLE_ANNOTATION>
    </ANNOTATION>
  </TIER>
  <LINGUISTIC_TYPE LINGUISTIC_TYPE_ID="default-lt" TIME_ALIGNABLE="true" />
</ANNOTATION_DOCUMENT>`;
export const coverageScenarios = {
  'exchange.previewImport|participants|desktop:call': (verify) => {
    const f = fixture(),
      dir = tempFolder('participants-'),
      file = join(dir, 'one.eaf');
    writeFileSync(file, annotation.replace('<TIER TIER_ID', '<TIER PARTICIPANT="Alex" TIER_ID'));
    writeFileSync(join(dir, 'test.wav'), 'media');
    const input = { grantId: grantExchangePath(f.sessionId, file, 'import') };
    const preview = verify(readEffect(f, input));
    expect(preview).toMatchObject({
      basis: expect.any(String),
      sources: [{ name: 'Alex', tier: 'transcription', source: '0' }],
    });
    expect(f.call('exchange.previewImport', input)).toEqual(preview);
    f.call('exchange.releaseImport', input);
    expect(() => f.call('exchange.previewImport', input)).toThrow('not granted');
  },
  'exchange.importFile|sourceOnly|desktop:call': (verify) => {
    const f = fixture(),
      dir = tempFolder('excluded-'),
      file = join(dir, 'one.eaf');
    writeFileSync(file, annotation.replace('"role":"transcription"', '"role":"exclude"'));
    const operationId = 'import-source',
      input = {
        grantId: grantExchangePath(f.sessionId, file, 'import'),
        operationId,
        configuration: annotationFixtureFields(f.db, 'Excluded'),
      };
    const assets = () =>
      f.db.prepare('SELECT id FROM project_assets WHERE source_file_id IS NOT NULL').all();
    const capture = () => captureCoverage(f.db, assets().length, f.histories());
    const result = verify({
      db: f.db,
      sessionId: f.sessionId,
      input,
      capture,
      expected: { kind: 'projectAsset', operationId, scopes: [f.projectScope], value: 1 },
    });
    expect(result).toMatchObject({ written: 0 });
    const saved = assets();
    f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-source'));
    expect(assets()).toEqual([]);
    f.call('history.redo', f.request(f.projectScope, 'redo', 'redo-source'));
    f.reopen();
    expect(assets()).toEqual(saved);
    expect(f.call('manuscripts.list')).toHaveLength(3);
  },

  'exchange.importFile|lift|desktop:call': (verify) => {
    const f = fixture(),
      dir = tempFolder('lift-'),
      file = join(dir, 'words.lift');
    writeFileSync(
      file,
      '<lift version="0.13"><entry id="e1"><lexical-unit><form lang="und"><text>word</text></form></lexical-unit><sense id="s1"><illustration href="example.png"/><definition><form lang="und"><text>meaning</text></form></definition></sense></entry></lift>',
    );
    writeFileSync(join(dir, 'example.png'), 'sample');
    const operationId = 'import-lift',
      input = { grantId: grantExchangePath(f.sessionId, file, 'import'), operationId };
    const entries = () =>
      f.db
        .prepare(
          "SELECT l.id,l.entry_json,l.provenance_json,p.asset_id FROM lexemes l JOIN project_asset_links p ON p.lexeme_id=l.id WHERE l.kind='entry'",
        )
        .all();
    const capture = () => captureCoverage(f.db, entries().length, f.histories());
    const result = verify({
      db: f.db,
      sessionId: f.sessionId,
      input,
      capture,
      expected: { kind: 'liftImport', operationId, scopes: [f.projectScope], value: 1 },
    });
    expect(result).toMatchObject({ written: 1 });
    const saved = capture(),
      rows = entries();
    expect(f.call('exchange.importFile', input)).toEqual(result);
    expect(capture()).toEqual(saved);
    f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-lift'));
    expect(entries()).toEqual([]);
    expect(f.db.prepare("SELECT id FROM lexemes WHERE kind='entry'").all()).toEqual([]);
    f.call('history.redo', f.request(f.projectScope, 'redo', 'redo-lift'));
    f.reopen();
    expect(entries()).toEqual(rows);
  },

  'exchange.importFile|annotation|desktop:call': (verify) => {
    const f = fixture(),
      dir = tempFolder('annotation-'),
      file = join(dir, 'one.eaf'),
      roles = join(dir, 'selected.txt');
    writeFileSync(file, annotation);
    writeFileSync(roles, transcriptionRole);
    writeFileSync(join(dir, 'test.wav'), 'media');
    const grants = () => ({
      grantId: grantExchangePath(f.sessionId, file, 'import'),
      rolesGrantId: grantExchangePath(f.sessionId, roles, 'import-roles'),
    });
    const before = f.histories();
    expect(() => f.call('exchange.importFile', grants())).toThrow();
    expect(f.histories()).toEqual(before);
    const operationId = 'import-annotation',
      input = {
        ...grants(),
        operationId,
        configuration: annotationFixtureFields(f.db, 'Imported'),
      };
    const find = () =>
      f
        .call<{ id: string; title: { und: string } }[]>('manuscripts.list')
        .find((m) => m.title.und === 'Imported');
    const capture = () => {
      const histories = f.histories(),
        created = find();
      if (created) {
        const scope = manuscriptScope(created.id);
        histories[scope] = f.state(scope);
      }
      return captureCoverage(f.db, created !== undefined, histories);
    };
    const result = verify({
      db: f.db,
      sessionId: f.sessionId,
      input,
      capture,
      expected: { kind: 'manuscriptCreate', operationId, scopes: [f.projectScope], value: true },
    });
    expect(result).toMatchObject({ written: 1 });
    const saved = capture(),
      id = find()!.id;
    expect(f.call('exchange.importFile', input)).toEqual(result);
    expect(capture()).toEqual(saved);
    const assets = () => f.db.prepare('SELECT id FROM project_assets ORDER BY id').all();
    const retained = assets();
    f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-import'));
    expect(find()).toBeUndefined();
    expect(assets()).toEqual(retained);
    f.call('history.redo', f.request(manuscriptScope(id), 'redo', 'redo-import'));
    f.reopen();
    expect(find()?.id).toBe(id);
    expect(
      f.db
        .prepare(
          'SELECT u.id FROM units u JOIN layers l ON l.id=u.layer_id WHERE l.manuscript_id=?',
        )
        .all(id),
    ).toHaveLength(1);
  },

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
