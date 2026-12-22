import { expect } from 'vitest';
import type { VerifyCoverageEffect } from './historyCoverage.cases';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { prepareAssetCandidate, describeAssetCandidate } from './projectAssetCandidates';
import { desktopSessionEpoch } from './projectSession';
import { fixture, tempFolder, linkSharedAsset } from './historyCoverage.fixture';
import { readEffect } from './historyCoverage.queries';
import { edit } from './historyCoverage.edit';
import type { ParticipantDetail, ParticipantRow } from './participantTypes';

function setup() {
  const f = fixture();
  const detail = (id: string | null) => f.call<ParticipantDetail>('participants.detail', { id });
  const list = () => f.call<ParticipantRow[]>('participants.directory');
  const seed = () => {
    const { basis, data } = detail(null);
    return f.call<{ id: string }>('participants.save', {
      id: null,
      basis,
      action: 'save',
      operationId: 'seed-participant',
      data: { ...data, fields: { name: 'Lin' }, projectRoles: ['translator'] },
    }).id;
  };
  return { f, detail, list, seed };
}

const material = {
  people: [{ personId: 'new', roles: ['speaker', 'translator'] }],
  genres: ['g'],
  keywords: ['k'],
  newPeople: [{ draftId: 'new', pseudonym: 'River', fieldValues: {}, definitionRevisions: {} }],
  newTerms: [
    { draftId: 'g', kind: 'genre', label: 'Narrative' },
    { draftId: 'k', kind: 'keyword', label: 'Fall' },
  ],
  termRevisions: { speaker: 0, translator: 0 },
};
function counts(rows?: import('./materialTypes').MaterialRelations) {
  return [
    rows?.people.length,
    rows?.people[0]?.roles.length,
    rows?.genres.length,
    rows?.keywords.length,
  ];
}
export const coverageScenarios = {
  'assets.patch|roster|desktop:call': (verify) => {
    const f = fixture();
    const { assetId, get } = linkSharedAsset(f);
    const {
      metadata_revision: assetExpectedRevision,
      lifecycle_generation: assetExpectedGeneration,
    } = get().asset;
    const c = edit(
      f,
      { assetId, assetExpectedRevision, assetExpectedGeneration, patch: { material } },
      () => counts(get().relations),
      [1, 2, 1, 1],
      [f.projectScope, f.a.scope, f.b.scope],
      'projectAsset',
    );
    const result = verify(c.effect);
    c.check(() => expect(f.call('assets.patch', c.effect.input)).toEqual(result));
    expect(get().relations).toEqual((result as import('./projectAssets').AssetSnapshot).relations);
  },
  'manuscripts.metadata.update|roster|desktop:call': (verify) => {
    const f = fixture(),
      id = f.a.scope.slice(11);
    const get = () =>
      f.call<import('./metadataSnapshot').MetadataSnapshot>('manuscripts.metadata.get', { id });
    const {
      revision: expectedRevision,
      lifecycleGeneration: expectedGeneration,
      objectLanguages,
      workingLanguages,
    } = get();
    const c = edit(
      f,
      {
        id,
        expectedRevision,
        expectedGeneration,
        patch: { objectLanguages, workingLanguages, newLanguages: [], material },
      },
      () => counts(get().relations),
      [1, 2, 1, 1],
      [f.a.scope, f.projectScope],
      'metadata',
    );
    const result = verify(c.effect);
    c.check(() => expect(f.call('manuscripts.metadata.update', c.effect.input)).toEqual(result));
    expect(get().relations).toEqual(
      (result as import('./metadataSnapshot').MetadataSnapshot).relations,
    );
  },

  'material.options|source|desktop:call': (verify) => {
    const f = fixture();
    const id = f.a.scope.slice(11);
    const current = f.call<import('./metadataSnapshot').MetadataSnapshot>(
      'manuscripts.metadata.get',
      { id },
    );
    expect(verify(readEffect(f, { kind: 'manuscript', id }))).toMatchObject({
      revision: current.revision,
      generation: current.lifecycleGeneration,
      source: { people: [] },
      timeline: [],
      terms: expect.arrayContaining([expect.objectContaining({ id: 'speaker' })]),
    });
  },
  'participants.directory|roles|desktop:call': (verify) => {
    const { f, seed } = setup(),
      id = seed();
    expect(verify(readEffect(f))).toMatchObject([
      { id, name: 'Lin', roles: [{ id: 'translator' }] },
    ]);
    expect(f.call<ParticipantRow[]>('participants.directory')[0]).not.toHaveProperty('member');
    expect(f.call('participants.detail', { id })).toMatchObject({
      data: { projectRoles: ['translator'] },
    });
  },
  'participants.detail|profile|desktop:call': (verify) => {
    const { f, seed } = setup(),
      id = seed();
    expect(verify(readEffect(f, { id }))).toMatchObject({
      id,
      referenced: false,
      restricted: false,
      data: { fields: { code: 'P001', name: 'Lin' }, projectRoles: ['translator'] },
    });
    expect(f.call('participants.directory')).toMatchObject([{ id, name: 'Lin' }]);
  },
  'participants.save|create|desktop:call': (verify) => {
    const { f, detail, list } = setup();
    const { basis, data } = detail(null);
    const c = edit(
      f,
      { id: null, basis, action: 'save', data },
      () => list().map((row) => [row.code, row.name, row.roles]),
      [['P001', null, []]],
      [f.projectScope],
      'participant',
    );
    const created = verify(c.effect) as { id: string };
    expect(list()).toMatchObject([{ id: created.id }]);
    c.check(() => f.call('participants.save', c.effect.input));
    expect(detail(created.id)).toMatchObject({
      data: { fields: { code: 'P001' }, projectRoles: [] },
    });
  },
  'participants.save|localProof|desktop:call': async (verify) => {
    const { f, detail, list } = setup();
    const scope = {
      sessionId: f.sessionId,
      ownerId: 0,
      folder: f.folder,
      epoch: desktopSessionEpoch(),
    };
    const source = tempFolder('jieyu-history-proof-');
    const evidence = [];
    for (const [file, bytes] of [
      ['signature.txt', 'consent'],
      ['voice.wav', 'speech'],
      ['duplicate.wav', ''],
    ] as const) {
      const path = join(source, file);
      writeFileSync(path, bytes);
      const candidateId = await prepareAssetCandidate(
        scope,
        path,
        () => true,
        async () => ({ status: 'ready', durationSec: 2 }),
      );
      const { duplicates, sha256 } = describeAssetCandidate(f.db, scope, candidateId);
      const prior = duplicates[0];
      evidence.push({
        assetId: prior?.id ?? candidateId,
        sha256,
        startMs: null,
        endMs: null,
        local: prior
          ? { kind: 'reuse', candidateId, assetExpectedRevision: prior.metadata_revision }
          : { kind: 'new', candidateId, displayName: file, sourceText: null },
      });
    }
    const { basis, data } = detail(null);
    const read = () => [
      list().length,
      detail(null).assets.length,
      ...['speaker_consent_evidence', 'asset_sensitivity'].map(
        (table) =>
          (f.db.prepare('SELECT COUNT(*) AS count FROM ' + table).get() as { count: number }).count,
      ),
    ];
    const c = edit(
      f,
      { id: null, basis, action: 'save', data: { ...data, evidence } },
      read,
      [1, 3, 3, 3],
      [f.projectScope],
      'participant',
    );
    const created = verify(c.effect) as { id: string };
    c.check(() => f.call('participants.save', c.effect.input));
    expect(
      detail(created.id)
        .data.evidence.map((e) => e.sha256)
        .sort(),
    ).toEqual(evidence.map((e) => e.sha256).sort());
  },
  'participants.save|edit|desktop:call': (verify) => {
    const { f, detail, list, seed } = setup(),
      id = seed();
    const { basis, data, assets } = detail(id);
    const { id: assetId, sha256 } = assets[0]!;
    const evidence = [{ assetId, sha256, startMs: 50, endMs: 150 }];
    const languages = [
      {
        id: 'first',
        externalLabel: 'Local',
        languageId: null,
        relationship: 'native',
        fromChildhood: false,
        acquiredAge: 1.5,
        proficiency: null,
        frequency: null,
        contexts: null,
        listening: null,
        speaking: null,
        reading: null,
        writing: null,
      },
    ];
    const read = () => {
      const { fields, evidence, languages } = detail(id).data;
      return {
        name: fields.name,
        schoolYears: fields.schoolYears,
        residenceYears: fields.residenceYears,
        roles: list()[0]!
          .roles.map((r) => r.label)
          .sort(),
        languages,
        evidence,
      };
    };
    const next = {
      ...data,
      fields: { ...data.fields, name: 'Ling', schoolYears: 12.5, residenceYears: 0.5 },
      newRoles: ['Archivist'],
      evidence,
      languages,
    };
    const c = edit(
      f,
      { id, basis, action: 'save', data: next },
      read,
      {
        name: 'Ling',
        schoolYears: 12.5,
        residenceYears: 0.5,
        roles: ['Archivist', 'translator'],
        languages,
        evidence,
      },
      [f.projectScope],
      'participant',
    );
    expect(verify(c.effect)).toEqual({ id });
    c.check(() => f.call('participants.save', c.effect.input));
    expect(detail(id).referenced).toBe(true);
  },
  'participants.save|clearRoles|desktop:call': (verify) => {
    const { f, detail, list, seed } = setup(),
      id = seed();
    const { data, basis } = detail(id);
    const read = () => ({ name: list()[0]!.name, roles: detail(id).data.projectRoles });
    const c = edit(
      f,
      { id, basis, action: 'save', data: { ...data, projectRoles: [] } },
      read,
      { name: 'Lin', roles: [] },
      [f.projectScope],
      'participant',
    );
    expect(verify(c.effect)).toEqual({ id });
    c.check(() => f.call('participants.save', c.effect.input));
    expect(list()).toMatchObject([{ id, name: 'Lin', roles: [] }]);
  },
  'participants.save|delete|desktop:call': (verify) => {
    const { f, detail, list, seed } = setup(),
      id = seed();
    const c = edit(
      f,
      { id, basis: detail(id).basis, action: 'delete' },
      list,
      [],
      [f.projectScope],
      'participant',
    );
    expect(verify(c.effect)).toEqual({ id });
    c.check(() => f.call('participants.save', c.effect.input));
    expect(detail(null).nextCode).toBe('P002');
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void | Promise<void>>;
