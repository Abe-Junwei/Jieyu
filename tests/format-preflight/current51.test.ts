import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { it, expect } from 'vitest';
import { setup, webm } from '../../src/db/desktop/participantWebmProof.fixture';
import { tempFolder } from '../../src/db/desktop/historyCoverage.fixture';
import { checkSerials } from '../../src/db/desktop/personSerials';
import { participantData } from '../../src/db/desktop/participantRead';
import { assetContentFile } from '../../src/db/desktop/projectAssetContent';
import { readAssetSnapshot } from '../../src/db/desktop/projectAssets';
import { readRelations } from '../../src/db/desktop/materialRelations';
import { getUnit } from '../../src/db/desktop/units';
import type { MetadataSnapshot } from '../../src/db/desktop/metadataSnapshot';
import {
  exportDesktopManuscriptJyt,
  exportDesktopJym,
  importDesktopJyt,
  importDesktopJym,
} from '../../src/db/desktop/projectExchange';
import { saveDailyProjectBackup, restoreDailyBackup } from '../../src/db/desktop/dailyBackup';
import {
  openDesktopSession,
  requireDesktopSession,
  closeDesktopSession,
} from '../../src/db/desktop/projectSession';
import { callDesktopSession } from '../../src/db/desktop/desktopCall';

type Db = ReturnType<typeof setup>['f']['db'];
const edits = (db: Db) =>
  db.prepare('SELECT * FROM edit_receipts ORDER BY operation_id').all() as {
    operation_id: string;
  }[];
const saves = (db: Db) =>
  db.prepare('SELECT * FROM text_save_receipts ORDER BY operation_id').all() as {
    operation_id: string;
  }[];

async function register() {
  const { f, read, prepare, save, interval } = setup();
  const id = f.a.scope.slice('manuscript/'.length),
    other = f.b.scope.slice('manuscript/'.length);
  const candidateId = await prepare();
  const witness = await save({
    ...interval,
    assetId: candidateId,
    local: { kind: 'new', candidateId, displayName: 'Proof', sourceText: null },
  });
  const proof = read(witness.id).data.evidence[0]!.assetId;
  const { basis, data } = read();
  const speaker = f.call<{ id: string }>('participants.save', {
    id: null,
    action: 'save',
    operationId: 'speaker',
    basis,
    data: {
      ...data,
      fields: { pseudonym: 'River', residenceYears: 1.5, schoolYears: 12.5 },
      projectRoles: ['consultant'],
    },
  });
  const meta = f.call<MetadataSnapshot>('manuscripts.metadata.get', { id });
  const assetId = meta.source!.assetId;
  const source = readAssetSnapshot(f.db, assetId)!.asset;
  const languages = [{ languageId: 'synthetic-fixture-language', orthographyId: null }];
  f.call('assets.patch', {
    operationId: 'source',
    assetId,
    assetExpectedRevision: source.metadata_revision,
    assetExpectedGeneration: source.lifecycle_generation,
    patch: {
      languages,
      material: {
        people: [{ personId: speaker.id, roles: ['speaker'] }],
        genres: [],
        keywords: ['topic'],
        newPeople: [],
        newTerms: [{ draftId: 'topic', kind: 'keyword', label: 'Water' }],
        termRevisions: { speaker: 0 },
      },
    },
  });
  f.call('manuscripts.metadata.update', {
    id,
    operationId: 'manuscript',
    expectedRevision: meta.revision,
    expectedGeneration: meta.lifecycleGeneration,
    patch: {
      title: 'Story',
      objectLanguages: meta.objectLanguages,
      workingLanguages: meta.workingLanguages,
      newLanguages: [],
      material: {
        people: [{ personId: 'new', roles: ['translator'] }],
        genres: ['kind'],
        keywords: [],
        newPeople: [
          { draftId: 'new', pseudonym: 'Hill', fieldValues: {}, definitionRevisions: {} },
        ],
        newTerms: [{ draftId: 'kind', kind: 'genre', label: 'Narrative' }],
        termRevisions: { translator: 0 },
      },
    },
  });
  const manuscript = readRelations(f.db, { kind: 'manuscript', id });
  const recipient = manuscript.people[0]!.personId;
  const unitIds = [f.a.unit.id];
  f.call('speakers.assign', { unitIds, speakerId: speaker.id, operationId: 'speaking' });
  f.call('speakers.assign', {
    unitIds,
    audience: null,
    recipientIds: [recipient],
    operationId: 'listening',
  });
  for (const [unit, text] of [
    [f.a.unit, 'Selected'],
    [f.b.unit, 'Excluded'],
  ] as const)
    f.call('units.updateText', {
      unitId: unit.id,
      textLayerId: unit.layerId,
      text,
      operationId: text,
    });
  f.call('assets.link', {
    assetId: proof,
    assetExpectedRevision: readAssetSnapshot(f.db, proof)!.asset.metadata_revision,
    target: { kind: 'manuscript', id: other },
    operationId: 'proof-link',
  });
  const asset = readAssetSnapshot(f.db, assetId)!;
  expect(asset.languages).toEqual(languages);
  expect(asset.relations!.people).toEqual([{ personId: speaker.id, roles: ['speaker'] }]);
  expect(manuscript.people).toEqual([{ personId: recipient, roles: ['translator'] }]);
  return { f, id, other, witness, proof, speaker, recipient, manuscript, assetId, asset, interval };
}

it('round-trips one 55 project across scoped JYT, project JYM and two independent backup paths', async () => {
  const { f, id, other, witness, proof, speaker, recipient, manuscript, assetId, asset, interval } =
    await register();
  f.db.exec(`INSERT INTO naming_presets VALUES('rule','Story','story','story',81,80,0,5,2);
    INSERT INTO naming_prefixes VALUES('words','rule',40),('story','rule',80)`);
  const presets = (db: Db) => db.prepare('SELECT * FROM naming_presets').all();
  const prefixes = (db: Db) => db.prepare('SELECT * FROM naming_prefixes ORDER BY prefix').all();
  const originalPresets = presets(f.db),
    originalPrefixes = prefixes(f.db);
  const originalEdits = edits(f.db),
    originalSaves = saves(f.db);
  expect(originalEdits.map((r) => r.operation_id)).toEqual(
    expect.arrayContaining(['proof-link', 'speaker', 'source', 'manuscript']),
  );
  expect(originalSaves.map((r) => r.operation_id)).toEqual(['Excluded', 'Selected']);
  const verify = (db: Db, folder: string, kind: 'scoped' | 'exchange' | 'backup') => {
    const scoped = kind === 'scoped';
    expect(db.pragma('user_version', { simple: true })).toBe(55);
    expect(db.pragma('foreign_key_check')).toEqual([]);
    expect(getUnit(db, f.a.unit.id)).toMatchObject({
      text: 'Selected',
      speakerId: speaker.id,
      recipientIds: [recipient],
      startMs: 0,
      endMs: 1000,
    });
    expect(participantData(db, speaker.id)).toMatchObject({
      fields: { code: 'P002', pseudonym: 'River', residenceYears: 1.5, schoolYears: 12.5 },
      projectRoles: ['consultant'],
    });
    expect(participantData(db, recipient)).toMatchObject({
      fields: { code: 'P003', pseudonym: 'Hill' },
      projectRoles: [],
    });
    expect(readRelations(db, { kind: 'manuscript', id })).toEqual(manuscript);
    expect(readAssetSnapshot(db, assetId)).toMatchObject({
      languages: asset.languages,
      relations: asset.relations,
    });
    const term = db.prepare('SELECT label FROM participant_terms WHERE id=?');
    expect(term.get(manuscript.genres[0])).toEqual({ label: 'Narrative' });
    expect(term.get(asset.relations!.keywords[0])).toEqual({ label: 'Water' });
    expect(checkSerials(db)).toEqual(
      scoped ? { high: 0, used: new Set([2, 3]) } : { high: 3, used: new Set([1, 2, 3]) },
    );
    expect(edits(db)).toEqual(kind === 'backup' ? originalEdits : []);
    expect(saves(db)).toEqual(kind === 'backup' ? originalSaves : []);
    expect(presets(db)).toEqual(kind === 'backup' ? originalPresets : []);
    expect(prefixes(db)).toEqual(kind === 'backup' ? originalPrefixes : []);
    expect(existsSync(join(folder, assetContentFile(db, assetId).relpath))).toBe(!scoped);
    if (scoped) {
      expect(db.prepare('SELECT id FROM manuscripts').all()).toEqual([{ id }]);
      expect(db.prepare('SELECT id FROM speakers WHERE id=?').get(witness.id)).toBeUndefined();
      expect(readAssetSnapshot(db, proof)).toBeNull();
      expect(db.prepare('SELECT * FROM speaker_consent_evidence').all()).toEqual([]);
      expect(db.prepare('SELECT * FROM asset_sensitivity').all()).toEqual([]);
    } else {
      expect(getUnit(db, f.b.unit.id)).toMatchObject({ text: 'Excluded' });
      expect(participantData(db, witness.id)).toMatchObject({
        fields: { code: 'P001' },
        evidence: [{ ...interval, assetId: proof }],
      });
      expect(
        db.prepare('SELECT category FROM asset_sensitivity WHERE asset_id=?').all(proof),
      ).toContainEqual({ category: 'consent' });
      expect(readFileSync(join(folder, assetContentFile(db, proof).relpath))).toEqual(webm(true));
    }
  };
  f.reopen();
  verify(f.db, f.folder, 'backup');
  expect(() => exportDesktopManuscriptJyt(f.db, [other])).toThrow('restricted original');
  const single = exportDesktopManuscriptJyt(f.db, [id]);
  const exchange = exportDesktopJym(f.db, f.folder);
  const backup = exportDesktopJym(f.db, f.folder, 'backup');
  const backupDir = tempFolder('current51-daily-');
  saveDailyProjectBackup({ db: f.db, folder: f.folder, backupDir, now: new Date(2026, 11, 21) });
  closeDesktopSession(f.sessionId);
  for (const kind of ['scoped', 'exchange', 'backup', 'daily'] as const) {
    const destination = tempFolder('current51-' + kind + '-');
    if (kind === 'scoped') importDesktopJyt(destination, single);
    else if (kind === 'daily') restoreDailyBackup({ backupDir, day: '2026-12-21', destination });
    else importDesktopJym(destination, kind === 'backup' ? backup : exchange);
    const open = () => openDesktopSession(destination, [destination]).sessionId;
    closeDesktopSession(open());
    const session = open();
    try {
      const db = requireDesktopSession(session).db;
      verify(db, destination, kind === 'daily' ? 'backup' : kind);
      const next = callDesktopSession(session, 'speakers.create', {
        name: 'Next',
        operationId: 'next',
      }) as { id: string };
      expect(participantData(db, next.id).fields.code).toBe(kind === 'scoped' ? 'P001' : 'P004');
    } finally {
      closeDesktopSession(session);
    }
  }
}, 15_000);
