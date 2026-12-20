// @vitest-environment node
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { fixture, tempFolder } from './historyCoverage.fixture';
import { grantExchangePath } from '../../desktop/exchangePathGrant';
import { annotationFixtureFields } from '../../test/desktopAnnotationFixture';
import { createSpeaker, readProfile } from './speakers';
import { createDefinition } from './customFields';
import { submitAnalysis, readAnalysisState, acceptAnalysis } from './analysisRestore';
import { readSpeakerAssignmentBasis } from './speakerAssign';
import { historyHoldsIds, manuscriptScope } from './sessionHistory';
import type { ImportPreview } from './annotationParticipants';
import { exportDesktopJym, importDesktopJym } from './projectExchange';
import { openProject } from './openProject';

function prepare() {
  const f = fixture(),
    dir = tempFolder('identity-preview-'),
    file = join(dir, 'talk.eaf'),
    wav = join(dir, 'test.wav');
  const tiers = ['A', 'B', 'C'];
  writeFileSync(
    file,
    `<?xml version="1.0" encoding="UTF-8"?>
<ANNOTATION_DOCUMENT>
<HEADER MEDIA_FILE="" TIME_UNITS="milliseconds">
<MEDIA_DESCRIPTOR MEDIA_URL="test.wav" MIME_TYPE="audio/x-wav"/>
${tiers.map((t) => `<PROPERTY NAME="jieyu:layer-meta:${t}">{"role":"transcription"}</PROPERTY>`).join('')}
</HEADER>
<TIME_ORDER><TIME_SLOT TIME_SLOT_ID="ts1" TIME_VALUE="0"/><TIME_SLOT TIME_SLOT_ID="ts2" TIME_VALUE="1000"/></TIME_ORDER>
${tiers
  .map(
    (t) => `<TIER TIER_ID="${t}" PARTICIPANT="Same" LINGUISTIC_TYPE_REF="default-lt">
<ANNOTATION><ALIGNABLE_ANNOTATION ANNOTATION_ID="${t}1" TIME_SLOT_REF1="ts1" TIME_SLOT_REF2="ts2">
<ANNOTATION_VALUE>spoken-${t}</ANNOTATION_VALUE></ALIGNABLE_ANNOTATION></ANNOTATION></TIER>`,
  )
  .join('')}
<LINGUISTIC_TYPE LINGUISTIC_TYPE_ID="default-lt" TIME_ALIGNABLE="true"/></ANNOTATION_DOCUMENT>`,
  );
  writeFileSync(wav, 'synthetic');
  const old = createSpeaker(f.db, { name: 'Same' });
  const configuration = annotationFixtureFields(f.db, 'Talk');
  const make = () => {
    const grantId = grantExchangePath(f.sessionId, file, 'import');
    const preview = f.call<ImportPreview>('exchange.previewImport', { grantId });
    expect(preview.sources.map((s) => s.tier)).toEqual(tiers);
    const revision = preview.candidates.find((p) => p.id === old.id)!.revision;
    const participants = {
      basis: preview.basis,
      choices: [
        { source: '0', existing: old.id, revision },
        { source: '1', create: true },
        { source: '2', create: true },
      ],
    };
    return { configuration, operationId: 'import-test', grantId, participants };
  };
  return { f, old, make, wav, file };
}
type Db = ReturnType<typeof fixture>['db'];
function view(db: Db) {
  return {
    people: db.prepare('SELECT id,code,name FROM speakers ORDER BY code').all() as {
      id: string;
      code: string;
      name: string;
    }[],
    units: db
      .prepare(
        `SELECT u.id,u.speaker_id AS person,t.body,l.manuscript_id AS mid FROM units u JOIN unit_texts t ON u.id=t.unit_id JOIN layers l ON u.layer_id=l.id WHERE t.body LIKE 'spoken-%' ORDER BY t.body`,
      )
      .all() as { id: string; person: string | null; body: string; mid: string }[],
    serials: db.prepare('SELECT * FROM person_serials ORDER BY serial').all(),
    receipts: db.prepare('SELECT operation_id FROM edit_receipts ORDER BY operation_id').all(),
  };
}

it.each(['omitted', 'duplicate', 'selection', 'source', 'audio', 'receipt'])(
  'blocks %s without creating partial profiles',
  (kind) => {
    const { f, make, wav, file } = prepare();
    const input = make();
    if (kind === 'duplicate') input.participants.choices[1]!.source = '0';
    if (kind === 'source')
      writeFileSync(file, readFileSync(file, 'utf8').replace('spoken-A', 'changed'));
    if (kind === 'audio') writeFileSync(wav, 'changed audio');
    if (kind === 'selection') f.db.exec('UPDATE speakers SET profile_revision=profile_revision+1');
    if (kind === 'receipt')
      f.db.exec(
        'CREATE TEMP TRIGGER skipped BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(IGNORE); END',
      );
    const saved = view(f.db),
      history = f.histories();
    const { participants: _participants, ...unmapped } = input;
    expect(() => f.call('exchange.importFile', kind === 'omitted' ? unmapped : input)).toThrow();
    expect(view(f.db)).toEqual(saved);
    expect(f.histories()).toEqual(history);
    if (kind !== 'receipt') {
      const dir = join(f.folder, 'sources');
      expect(existsSync(dir) ? readdirSync(dir) : []).toEqual([]);
    }
    f.reopen();
    expect(view(f.db)).toEqual(saved);
  },
);

it('blocks the whole step on a late reference or lost receipt, replays the same IDs, and restores JYM', () => {
  const { f, make, old } = prepare();
  const input = make();
  const result = f.call('exchange.importFile', input);
  expect(result).toMatchObject({ written: 3 });
  const saved = view(f.db),
    history = f.histories();
  expect(saved.people.map((p) => p.code)).toEqual(['P001', 'P002', 'P003']);
  expect(saved.people[0]!.id).toBe(old.id);
  expect(saved.units.map((u) => u.person)).toEqual(saved.people.map((p) => p.id));
  const undo = f.request(f.projectScope, 'undo', 'undo-test'),
    mid = saved.units[0]!.mid;
  f.db.prepare('INSERT INTO project_members VALUES(?)').run(saved.people[2]!.id);
  expect(() => f.call('history.undo', undo)).toThrow();
  expect(f.histories()).toEqual(history);
  expect(view(f.db)).toEqual(saved);
  f.db.prepare('DELETE FROM project_members WHERE person_id=?').run(saved.people[2]!.id);
  f.db.exec(
    'CREATE TEMP TRIGGER skipped BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(IGNORE); END',
  );
  expect(() => f.call('history.undo', undo)).toThrow('receipt readback failed');
  expect(f.histories()).toEqual(history);
  expect(view(f.db)).toEqual(saved);
  f.db.exec('DROP TRIGGER skipped');
  f.call('history.undo', undo);
  expect(f.call('exchange.importFile', input)).toEqual(result);
  const undone = view(f.db);
  expect(undone.people).toEqual([saved.people[0]]);
  expect(undone.units.map((u) => u.person)).toEqual([old.id, null, null]);
  expect(undone.serials).toEqual(saved.serials);
  expect(() => f.call('manuscripts.restore', { id: mid, operationId: 'illegal' })).toThrow();
  const redo = f.request(f.projectScope, 'redo', 'redo-test');
  f.db.exec(
    "CREATE TEMP TRIGGER skipped BEFORE INSERT ON speakers WHEN NEW.code='P003' BEGIN SELECT RAISE(IGNORE); END",
  );
  expect(() => f.call('history.redo', redo)).toThrow();
  expect(view(f.db)).toEqual(undone);
  f.db.exec('DROP TRIGGER skipped');
  f.call('history.redo', redo);
  const redone = view(f.db);
  expect(redone.units).toEqual(saved.units);
  expect(redone.people).toEqual(saved.people);
  expect(redone.serials).toEqual(saved.serials);
  const backup = tempFolder('import-jym-');
  importDesktopJym(backup, exportDesktopJym(f.db, f.folder, 'backup'));
  f.reopen();
  expect(view(f.db)).toEqual(redone);
  const db = openProject(backup);
  try {
    expect(view(db.db)).toEqual(redone);
  } finally {
    db.close();
  }
});

it('prevents isolated restore after reopen, retains issued numbers and permits final purge', () => {
  const { f, make, old } = prepare();
  f.call('exchange.importFile', make());
  const id = view(f.db).units[0]!.mid;
  f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-test'));
  f.reopen();
  expect(f.call('manuscripts.listDeleted')).toContainEqual(
    expect.objectContaining({ id, importRetracted: true }),
  );
  expect(() => f.call('manuscripts.restore', { id, operationId: 'illegal' })).toThrow();
  f.db
    .prepare(
      "UPDATE manuscripts SET retain_until='2001-01-01T00:00:00.000Z',reminder_shown_at='2001-01-01T00:00:00.000Z' WHERE id=?",
    )
    .run(id);
  f.call('manuscripts.purge', { id });
  f.reopen();
  expect(view(f.db).units).toEqual([]);
  expect(view(f.db).people.map((p) => p.id)).toEqual([old.id]);
  expect(createSpeaker(f.db, { name: 'Next' }).code).toBe('P004');
});

it.each(['undo', 'redo'] as const)(
  'keeps imported people held by another transcript’s %s stack',
  (branch) => {
    const { f, make } = prepare();
    f.call('exchange.importFile', make());
    const imported = view(f.db);
    const speakerId = imported.people[1]!.id;
    const unitIds = [f.a.unit.id];
    const target = { unitIds, speakerId };
    f.call('speakers.assign', {
      ...target,
      assignmentBasis: readSpeakerAssignmentBasis(f.db, target),
      operationId: 'assign-new',
    });
    if (branch === 'undo') {
      f.call('speakers.clear', {
        unitIds,
        assignmentBasis: readSpeakerAssignmentBasis(f.db, { unitIds }),
        operationId: 'clear-new',
      });
    } else f.call('history.undo', f.request(f.a.scope, 'undo', 'undo-assign'));
    const assignee = () =>
      f.call<{ speakerId: string | null }>('units.get', { id: unitIds[0] }).speakerId;
    expect(assignee()).toBeNull();
    expect(historyHoldsIds(f.sessionId, f.a.scope, new Set([speakerId]))).toBe(true);
    const request = f.request(f.projectScope, 'undo', 'undo-import');
    const scope = manuscriptScope(imported.units[0]!.mid);
    const before = view(f.db),
      stacks = f.histories(),
      own = f.state(scope);
    expect(() => f.call('history.undo', request)).toThrow('annotation import is stale');
    expect(f.histories()).toEqual(stacks);
    expect(f.state(scope)).toEqual(own);
    expect(view(f.db)).toEqual(before);
    f.call('history.' + branch, f.request(f.a.scope, branch, 'restore-assign'));
    expect(assignee()).toBe(speakerId);
    const after = view(f.db);
    f.reopen();
    expect(view(f.db)).toEqual(after);
    expect(assignee()).toBe(speakerId);
  },
);

it.each(['projectRoles', 'catalogLanguages'] as const)(
  'restores the imported profile before replaying %s',
  (field) => {
    const { f, make } = prepare();
    f.call('exchange.importFile', make());
    const id = view(f.db).people[1]!.id;
    const value =
      field === 'projectRoles' ? ['speaker', 'translator'] : ['synthetic-fixture-language'];
    f.call('speakers.patch', { id, operationId: 'patch', [field]: { expectedRevision: 0, value } });
    const expected = readProfile(f.db, id)![field];
    for (const [index, step] of (['undo', 'undo', 'redo', 'redo'] as const).entries())
      f.call('history.' + step, f.request(f.projectScope, step, 'step' + index));
    expect(readProfile(f.db, id)![field]).toEqual(expected);
    f.reopen();
    expect(readProfile(f.db, id)![field]).toEqual(expected);
  },
);

it.each(['node', 'relation', 'residue'])(
  'checks an analysis suggestion’s %s before retracting the transcript',
  (kind) => {
    const { f, make } = prepare(),
      node = kind === 'node';
    const definition = createDefinition(f.db, {
      targetType: node ? 'analysis-node' : 'analysis-relation',
      name: { zh: '关联' },
      fieldType: 'ref',
      targetTypes: ['unit'],
      cardinality: node ? 'one' : 'many',
    });
    f.call('exchange.importFile', make());
    const saved = view(f.db),
      stacks = f.histories(),
      unitId = f.a.unit.id;
    const ref = { targetType: 'unit', targetId: saved.units[1]!.id };
    const time = new Date().toISOString(),
      expected = readAnalysisState(f.db, unitId);
    const token = (id: string, index: number) => ({
      id,
      type: 'token',
      label: id,
      domain: {
        form: { default: 'A' },
        gloss: { zh: '例' },
        index,
        createdAt: time,
        updatedAt: time,
        provenance: { actorType: 'human', method: 'manual', createdAt: time },
      },
    });
    const graph = {
      payloadVersion: 1,
      id: 'g1',
      text: 'A',
      nodes: [
        {
          ...token('n1', 0),
          customFields: node ? { [definition.id]: ref } : {},
          residue: [
            {
              id: 'res',
              namespace: 'source',
              batchId: 'b1',
              localId: 'n1',
              body: ref,
              review: 'unreviewed',
              reviews: [],
            },
          ],
        },
        token('n2', 1),
      ],
      relations: [
        {
          id: 'r1',
          type: 'next',
          sourceId: 'n1',
          targetId: 'n2',
          customFields: kind === 'relation' ? { [definition.id]: [ref] } : {},
        },
      ],
    };
    const candidateId = submitAnalysis(f.db, {
      unitId,
      expected,
      definitionRevisions: expected.definitionRevisions,
      graph,
    }).id;
    const undo = () => f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-import'));
    if (kind === 'residue') undo();
    else {
      expect(undo).toThrow('annotation import is stale');
      expect(view(f.db)).toEqual(saved);
      expect(f.histories()).toEqual(stacks);
    }
    f.reopen();
    expect(view(f.db).people).toHaveLength(kind === 'residue' ? 1 : 3);
    expect(
      acceptAnalysis(f.db, { candidateId, expected: readAnalysisState(f.db, unitId) }).applied,
    ).toBe(true);
  },
);

it.each([
  'INSERT ON project_assets WHEN NEW.source_file_id IS NOT NULL',
  'UPDATE OF provenance_json ON unit_texts',
])(
  'rolls back the import on lost %s and reuses published bytes after renewed file access',
  (point) => {
    const { f, make } = prepare();
    const saved = view(f.db),
      history = f.histories();
    f.db.exec('CREATE TEMP TRIGGER skipped BEFORE ' + point + ' BEGIN SELECT RAISE(IGNORE); END');
    expect(() => f.call('exchange.importFile', make())).toThrow();
    expect(view(f.db)).toEqual(saved);
    expect(f.histories()).toEqual(history);
    f.db.exec('DROP TRIGGER skipped');
    expect(f.call('exchange.importFile', make())).toMatchObject({ written: 3 });
    const result = view(f.db);
    expect(result.people.map((p) => p.code)).toEqual(['P001', 'P002', 'P003']);
    expect(result.units.map((u) => u.person)).toEqual(result.people.map((p) => p.id));
    f.reopen();
    expect(view(f.db)).toEqual(result);
    expect(readdirSync(join(f.folder, 'sources'))).toHaveLength(1);
  },
);

it.each(['patch', 'link', 'drift'])(
  'undoing a media %s before import respects the verified source revision',
  (kind) => {
    const { f, make } = prepare();
    f.call('exchange.importFile', make());
    const { people, units } = view(f.db);
    const id = units[1]!.mid;
    const { asset_id: assetId } = f.db
      .prepare('SELECT asset_id FROM manuscripts WHERE id=?')
      .get(id) as { asset_id: string };
    if (kind === 'drift')
      f.db
        .prepare('UPDATE project_assets SET metadata_revision=metadata_revision+1 WHERE id=?')
        .run(assetId);
    const { asset } = f.call<import('./projectAssets').AssetSnapshot>('assets.get', { assetId });
    const input = {
      assetId,
      assetExpectedRevision: asset.metadata_revision,
      operationId: 'change',
    };
    if (kind === 'link') f.call('assets.link', { ...input, target: { kind: 'manuscript', id } });
    else
      f.call('assets.patch', {
        ...input,
        assetExpectedGeneration: asset.lifecycle_generation,
        patch: { displayName: 'Changed' },
      });
    const scope = kind === 'link' ? manuscriptScope(id) : f.projectScope;
    for (let i = 0; i < 2; i++) {
      f.call('history.undo', f.request(scope, 'undo', 'asset-u' + i));
      const undo = () => f.call('history.undo', f.request(f.projectScope, 'undo', 'import-u' + i));
      if (kind === 'drift') {
        const before = f.histories();
        expect(undo).toThrow('stale');
        expect(f.histories()).toEqual(before);
        break;
      }
      undo();
      expect(view(f.db).people).toEqual([people[0]]);
      f.call('history.redo', f.request(f.projectScope, 'redo', 'import-r' + i));
      f.call('history.redo', f.request(scope, 'redo', 'asset-r' + i));
    }
    f.reopen();
    expect(view(f.db)).toMatchObject({ people, units });
  },
);

it('replays two imports sharing media across an intervening asset edit', () => {
  const { f, make } = prepare();
  f.call('exchange.importFile', make());
  const { asset_id: assetId } = f.db
    .prepare('SELECT asset_id FROM manuscripts WHERE id=?')
    .get(view(f.db).units[1]!.mid) as { asset_id: string };
  const { asset } = f.call<import('./projectAssets').AssetSnapshot>('assets.get', { assetId });
  f.call('assets.patch', {
    assetId,
    operationId: 'patch',
    assetExpectedGeneration: asset.lifecycle_generation,
    assetExpectedRevision: asset.metadata_revision,
    patch: { displayName: 'Changed' },
  });
  f.call('exchange.importFile', { ...make(), operationId: 'again' });
  const { people, units } = view(f.db);
  expect(people).toHaveLength(5);
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 3; j++)
      f.call('history.undo', f.request(f.projectScope, 'undo', 'u' + i + j));
    expect(view(f.db).people).toEqual([people[0]]);
    for (let j = 0; j < 3; j++)
      f.call('history.redo', f.request(f.projectScope, 'redo', 'r' + i + j));
  }
  f.reopen();
  expect(view(f.db)).toMatchObject({ people, units });
});
