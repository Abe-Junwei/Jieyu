// @vitest-environment node
import { expect, it } from 'vitest';
import { exchange, folder, reopen, sample, type Db } from './project-people-fixture.probe';
import { peopleSession } from './project-people-session.probe';
import {
  createDefinition,
  setFieldValue,
  removeFieldValue,
  readFieldValue,
} from '../../src/db/desktop/customFields';
import {
  submitAnalysis,
  acceptAnalysis,
  readAnalysisState,
} from '../../src/db/desktop/analysisRestore';
import { time } from './project-people.probe';
import { create } from './project-people-round2.probe';
import type { ImportRows } from './project-people-import.probe';

function setup(db: Db) {
  create(db, 'prior', 'existing');
  db.exec("UPDATE speakers SET name='Same'");
  const command: ImportRows = {
    action: 'importRows',
    assetId: (db.prepare('SELECT id FROM project_assets').get() as { id: string }).id,
    languageId: 'synthetic-fixture-language',
    people: [
      { source: 'prior', existing: 'existing' },
      { source: 'one', create: { name: 'Same' } },
      { source: 'two', create: { name: 'Same' } },
    ],
    rows: [{ start: 0, end: 1000, text: 'hello', speaker: 'one', recipients: ['two', 'prior'] }],
  };
  const session = peopleSession(db);
  const request = { command, basis: session.preview(command).basis };
  const result = session.execute('file', request);
  return { session, request, result };
}

const profiles = (db: Db) =>
  db.prepare('SELECT id,code,name FROM speakers ORDER BY code').all() as {
    id: string;
    code: string;
    name: string;
  }[];
const view = (db: Db) => ({
  people: profiles(db),
  turns: db
    .prepare(
      `SELECT m.id AS manuscript,u.id AS unit,t.body,u.speaker_id AS speaker,r.person_id AS recipient
 FROM manuscripts m JOIN layers l ON l.manuscript_id=m.id JOIN units u ON u.layer_id=l.id
 JOIN unit_texts t ON t.unit_id=u.id JOIN unit_recipients r ON r.unit_id=u.id ORDER BY r.person_id`,
    )
    .all(),
  receipts: db.prepare('SELECT operation_id FROM edit_receipts ORDER BY operation_id').all(),
  serials: db.prepare('SELECT serial FROM person_serials ORDER BY serial').all(),
});

it.each(['asset', 'lock', 'language', 'lexeme', 'sense', 'evidence'])(
  'blocks the entire import undo on an external %s reference, retries and restores the original IDs',
  (kind) => {
    const dir = folder(),
      copy = folder();
    let saved!: ReturnType<typeof view>;
    sample(dir, (db, _, project, layerId) => {
      const { session, result, request } = setup(db);
      const before = view(db);
      const [prior, one, two] = before.people;
      expect(before.people.map((p) => p.code)).toEqual(['P001', 'P002', 'P003']);
      expect(before.turns).toEqual(
        [two!.id, prior!.id].sort().map((recipient) => ({
          manuscript: result.ids[0],
          unit: result.ids[1],
          body: 'hello',
          speaker: one!.id,
          recipient,
        })),
      );
      const undo = { action: 'undo' as const, ticket: session.history().undo! };
      const history = session.history();
      // The existing person has an independent project relationship and must survive.
      db.exec("INSERT INTO project_members VALUES('existing')");
      const id = one!.id,
        ref = { link: { targetType: 'speaker', targetId: id } };
      let release: () => void;
      if (kind === 'asset') {
        db.prepare('INSERT INTO asset_people SELECT id,? FROM project_assets').run(id);
        release = () => db.prepare('DELETE FROM asset_people WHERE person_id=?').run(id);
      } else if (kind === 'lock') {
        db.prepare('INSERT INTO layer_lane_locks VALUES(?,?,0)').run(layerId, id);
        release = () => db.prepare('DELETE FROM layer_lane_locks WHERE speaker_id=?').run(id);
      } else if (kind === 'language') {
        db.prepare('UPDATE languages SET custom_fields_json=?').run(JSON.stringify(ref));
        release = () => db.exec("UPDATE languages SET custom_fields_json='{}'");
      } else if (kind === 'evidence') {
        db.prepare(
          'INSERT INTO speaker_consent_evidence(speaker_id,asset_id,original_sha256) SELECT ?,a.id,m.sha256 FROM project_assets a JOIN media m ON m.id=a.media_id',
        ).run(id);
        release = () =>
          db.prepare('DELETE FROM speaker_consent_evidence WHERE speaker_id=?').run(id);
      } else {
        const data = kind === 'sense' ? { senseCustomFields: { s: ref } } : { customFields: ref };
        db.prepare(
          "INSERT INTO lexemes(id,kind,entry_json,jieyu_json,created_at,updated_at) VALUES('word','entry','{}',?,'t','t')",
        ).run(JSON.stringify(data));
        release = () => db.exec("UPDATE lexemes SET jieyu_json='{}'");
      }
      expect(() => session.execute('undo', undo)).toThrow();
      expect(session.history()).toEqual(history);
      expect(view(db)).toEqual(before);
      release();
      session.execute('undo', undo);
      expect(view(db)).toMatchObject({ people: [prior], turns: [], serials: before.serials });
      expect(db.prepare('SELECT person_id FROM project_members').all()).toEqual([
        { person_id: 'existing' },
      ]);
      expect(
        db.prepare('SELECT id FROM manuscripts WHERE id=?').get(result.ids[0]),
      ).toBeUndefined();
      expect(session.execute('file', request)).toEqual(result);
      expect(profiles(db)).toEqual([prior]);
      session.execute('redo', { action: 'redo', ticket: session.history().redo! });
      saved = view(db);
      expect(saved.turns).toEqual(before.turns);
      expect(saved.people).toEqual(before.people);
      expect(saved.serials).toEqual(before.serials);
      exchange.importDesktopJym(copy, exchange.exportDesktopJym(project.db, dir, 'backup'));
    });
    for (const root of [dir, copy]) reopen(root, (db) => expect(view(db)).toEqual(saved));
  },
);

// A real catalog write invalidates the old history generation even after removing the link.
it('protects a language reference across catalog revision changes', () => {
  const dir = folder();
  sample(dir, (db) => {
    const { session, request } = setup(db);
    const targetType = 'language' as const;
    const def = createDefinition(db, {
      targetType,
      name: { und: 'Participants' },
      fieldType: 'ref',
      targetTypes: ['speaker'],
      cardinality: 'many',
    });
    const loc = { definitionId: def.id, targetType, targetId: request.command.languageId };
    const saved = view(db);
    const value = [{ targetType: 'speaker', targetId: saved.people[1]!.id }];
    const frame = session.history();
    const undo = { action: 'undo' as const, ticket: frame.undo! };
    setFieldValue(db, { ...loc, expectedRevision: def.revision, value });
    expect(() => session.execute('undo', undo)).toThrow('stale history');
    expect(readFieldValue(db, def.id, targetType, loc.targetId)).toEqual(value);
    removeFieldValue(db, loc);
    expect(() => session.execute('undo', undo)).toThrow('stale history');
    expect(view(db)).toEqual(saved);
    expect(session.history()).toEqual(frame);
  });
  reopen(dir, (db) => expect(profiles(db)).toHaveLength(3));
});

it('keeps the source, issued numbers and original receipt across a failed undo, retry and reopen', () => {
  const dir = folder(),
    dest = folder();
  let intent!: Pick<ReturnType<typeof setup>, 'request' | 'result'>;
  const resources = (db: Db) =>
    db
      .prepare(
        'SELECT a.id,a.media_id,m.sha256 FROM project_assets a JOIN media m ON m.id=a.media_id',
      )
      .all();
  let assets!: ReturnType<typeof resources>;
  let undone!: ReturnType<typeof view>;
  sample(dir, (db) => {
    const { session, request, result } = setup(db);
    intent = { request, result };
    const before = view(db),
      frame = session.history();
    assets = resources(db);
    expect(assets).toHaveLength(1);
    const undo = { action: 'undo' as const, ticket: frame.undo! };
    db.exec(
      'CREATE TEMP TRIGGER skip BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(IGNORE); END',
    );
    expect(() => session.execute('undo', undo)).toThrow('receipt readback failed');
    expect(session.history()).toEqual(frame);
    expect(view(db)).toEqual(before);
    db.exec('DROP TRIGGER skip');
    session.execute('undo', undo);
    undone = view(db);
    expect(undone).toMatchObject({
      people: [before.people[0]],
      turns: [],
      serials: before.serials,
    });
    exchange.importDesktopJym(dest, exchange.exportDesktopJym(db, dir, 'backup'));
  });
  for (const root of [dir, dest])
    reopen(root, (db) => {
      const session = peopleSession(db);
      expect(session.execute('file', intent.request)).toEqual(intent.result);
      expect(session.history()).toMatchObject({ undoCount: 0, redoCount: 0 });
      expect(view(db)).toEqual(undone);
      expect(resources(db)).toEqual(assets);
      create(db, 'next', 'next');
      expect(profiles(db).map((p) => p.code)).toEqual(['P001', 'P004']);
    });
});

it.each(['node', 'relation', 'residue'])(
  'keeps a pending analysis usable after import undo checks its %s',
  (kind) => {
    const dir = folder(),
      copy = folder();
    let candidateId: string, saved: ReturnType<typeof view>;
    sample(dir, (db, _, project, layer) => {
      db.prepare(
        "INSERT INTO unit_texts(id,unit_id,layer_id,role,body,updated_at) VALUES ('ut','u',?,'transcription','ka',?)",
      ).run(layer, time);
      const node = kind === 'node';
      const def = createDefinition(db, {
        targetType: node ? 'analysis-node' : 'analysis-relation',
        name: { zh: '指向' },
        fieldType: 'ref',
        targetTypes: [node ? 'unit' : 'speaker'],
        cardinality: node ? 'one' : 'many',
      });
      const { session, result } = setup(db);
      const before = view(db),
        history = session.history();
      const ref = { targetType: 'speaker', targetId: before.people[1]!.id };
      const expected = readAnalysisState(db, 'u');
      const token = (id: string, index: number) => ({
        id,
        type: 'token',
        label: id,
        domain: {
          form: { default: 'ka' },
          gloss: { zh: '过去' },
          index,
          createdAt: time,
          updatedAt: time,
          provenance: { actorType: 'human', method: 'manual', createdAt: time },
        },
      });
      const prior = { targetType: 'speaker', targetId: 'existing' };
      const participants = kind === 'relation' ? [prior, ref] : [prior];
      const edge = { id: 'r1', type: 'next', sourceId: 'n1', targetId: 'n2' };
      const graph = {
        payloadVersion: 1,
        id: 'g1',
        text: 'ka',
        nodes: [
          {
            ...token('n1', 0),
            customFields: node ? { [def.id]: { targetType: 'unit', targetId: result.ids[1] } } : {},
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
        relations: [{ ...edge, customFields: node ? {} : { [def.id]: participants } }],
      };
      candidateId = submitAnalysis(db, {
        unitId: 'u',
        expected,
        definitionRevisions: expected.definitionRevisions,
        graph,
      }).id;
      const undo = () => session.execute('undo', { action: 'undo', ticket: history.undo! });
      if (kind === 'residue') {
        undo();
        expect(profiles(db)).toEqual([before.people[0]]);
      } else {
        expect(undo).toThrow(node ? 'import in use' : 'person in use');
        expect(session.history()).toEqual(history);
        expect(view(db)).toEqual(before);
      }
      saved = view(db);
      exchange.importDesktopJym(copy, exchange.exportDesktopJym(project.db, dir, 'backup'));
    });
    for (const root of [dir, copy])
      reopen(root, (db) => {
        expect(view(db)).toEqual(saved);
        expect(
          acceptAnalysis(db, { candidateId, expected: readAnalysisState(db, 'u') }).applied,
        ).toBe(true);
      });
  },
);
