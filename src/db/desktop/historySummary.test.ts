import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { fixture, linkSharedAsset } from './historyCoverage.fixture';
import type { readHistorySummary } from './historyJump';
import type { ParticipantData, ParticipantDetail } from './participantTypes';
import type { HistoryScope } from './sessionHistory';
import type { Unit } from './units';

function setup() {
  const f = fixture();
  const summary = (scopeId: HistoryScope = f.projectScope) =>
    f.call<ReturnType<typeof readHistorySummary>>('history.readSummary', { scopeId });
  const detail = (id: string | null) => f.call<ParticipantDetail>('participants.detail', { id });
  const save = (id: string | null, patch: Partial<ParticipantData>) => {
    const { data, basis } = detail(id);
    return f.call<{ id: string }>('participants.save', {
      operationId: randomUUID(),
      action: 'save',
      id,
      basis,
      data: { ...data, ...patch },
    }).id;
  };
  const step = (direction: 'undo' | 'redo', scopeId: HistoryScope = f.projectScope) =>
    f.call('history.' + direction, f.request(scopeId, direction, randomUUID()));
  return { f, summary, detail, save, step };
}

it('reprojects old and redo steps from the current profile and groups changed areas without field values', () => {
  const { f, summary, detail, save, step } = setup();
  const id = save(null, {
    fields: { name: 'Secret name', pseudonym: 'Lake', email: 'private@example.com' },
  });
  const prior = summary();
  save(id, {
    fields: {
      pseudonym: 'River',
      consentStatus: 'granted',
      consentNote: 'Secret note',
      notes: { en: 'Secret details' },
    },
    projectRoles: ['speaker'],
    languages: [
      {
        id: 'a',
        languageId: null,
        externalLabel: 'Secret language',
        fromChildhood: false,
        acquiredAge: 11,
        relationship: 'learned',
        proficiency: 'good',
        frequency: 'daily',
        contexts: 'work',
        listening: 'a',
        speaking: 'b',
        reading: 'c',
        writing: 'd',
      },
    ],
  });
  const edited = summary();
  expect(edited.rows).toHaveLength(prior.rows.length + 1);
  expect(edited.rows.at(-1)?.people).toMatchObject({
    action: 'edit',
    identities: [{ code: 'P001', alias: 'River' }],
    areas: ['basic', 'languages', 'roles', 'consent'],
  });
  expect(JSON.stringify(edited)).not.toMatch(/Secret|private@|Lake/);
  save(id, { fields: { accessRights: 'restricted' } });
  const limited = summary();
  expect(limited.rows.slice(-3).map((r) => r.people?.identities)).toEqual(
    Array(3).fill([{ code: 'P001' }]),
  );
  expect(JSON.stringify(limited)).not.toMatch(/Secret|private@|Lake|River/);
  step('undo');
  expect(summary().rows.at(-1)?.people?.identities).toEqual([{ code: 'P001', alias: 'River' }]);
  step('undo');
  expect(summary().rows.at(-1)?.people?.identities).toEqual([{ code: 'P001', alias: 'Lake' }]);
  step('undo');
  expect(
    summary()
      .rows.slice(-3)
      .every((r) => r.people?.identities.length === 0 && r.people.areas.length === 0),
  ).toBe(true);
  step('redo');
  step('redo');
  step('redo');
  expect(summary().rows).toEqual(limited.rows);
  f.reopen();
  expect(detail(id).restricted).toBe(true);
  expect(summary().rows).toEqual([]);
});

it('omits a real name reused as an alias and switches to generic actions after deletion', () => {
  const { f, summary, save, detail, step } = setup();
  const id = save(null, { fields: { name: 'Private', pseudonym: 'Private' } });
  expect(summary().rows.at(-1)?.people?.identities).toEqual([{ code: 'P001' }]);
  save(id, { fields: { pseudonym: 'Lake', code: 'R020' } });
  expect(summary().rows.at(-2)?.people?.identities).toEqual([{ alias: 'Lake', code: 'R020' }]);
  f.call('participants.save', {
    action: 'delete',
    id,
    basis: detail(id).basis,
    operationId: randomUUID(),
  });
  expect(summary().rows.at(-1)?.people).toMatchObject({
    action: 'delete',
    areas: [],
    identities: [],
  });
  expect(JSON.stringify(summary())).not.toMatch(/Private|Lake|P001|R020/);
  step('undo');
  expect(summary().rows.at(-1)?.people?.identities).toEqual([{ alias: 'Lake', code: 'R020' }]);
  expect(JSON.stringify(summary())).not.toMatch(/Private|P001/);
});

it('names only root segments, never leaks names, and checks project permissions for manuscript rows', () => {
  const { f, summary, save, step } = setup();
  const id = save(null, { fields: { name: 'Secret', pseudonym: 'Lake' } });
  const other = f.call<{ id: string }>('speakers.create', {
    name: 'Secret two',
    operationId: 'other',
  }).id;
  const right = f.call<Unit>('units.create', {
    layerId: f.a.unit.layerId,
    startMs: 1000,
    endMs: 1800,
    text: 'Secret segment',
  });
  const { id: layerId } = f.call<{ id: string }>('layers.create', {
    manuscriptId: f.a.scope.slice('manuscript/'.length),
    key: 'child',
    name: { und: 'Children' },
    tierType: 'time-subdivision',
    contentType: 'transcription',
    hosts: [{ hostLayerId: right.layerId }],
  });
  f.call('units.create', {
    layerId,
    parentUnitId: f.a.unit.id,
    startMs: 100,
    endMs: 900,
    text: 'Secret child',
  });
  const unitIds = [right.id, f.a.unit.id];
  const last = () => summary(f.a.scope).rows.at(-1)?.people;
  f.call('speakers.assign', { unitIds, speakerId: id });
  expect(last()).toMatchObject({
    action: 'assignSpeaker',
    segments: [1, 2],
    segmentCount: 2,
    identities: [{ code: 'P001', alias: 'Lake' }],
  });
  save(id, { fields: { consentStatus: 'withdrawn' } });
  expect(last()?.identities).toEqual([{ code: 'P001' }]);
  step('undo');
  f.call('speakers.clear', { unitIds });
  expect(last()).toMatchObject({ action: 'clearSpeaker', identities: [], segments: [1, 2] });
  f.call('speakers.assign', {
    unitIds,
    recipientIds: [other],
    recipientAction: 'add',
    audience: null,
  });
  expect(last()).toMatchObject({ action: 'assignRecipients', identities: [{ code: 'P002' }] });
  for (const audience of ['unknown', 'everyone', null]) {
    f.call('speakers.assign', { unitIds, recipientIds: [], audience });
    expect(last()).toMatchObject({ action: audience ?? 'clearRecipients', identities: [] });
  }
  f.call('speakers.assign', { unitIds: [right.id], speakerId: id });
  f.call('speakers.assign', {
    unitIds: [right.id],
    recipientIds: [id],
    audience: null,
    confirm: true,
  });
  expect(last()).toMatchObject({
    action: 'reassign',
    segments: [2],
    identities: [{ code: 'P001', alias: 'Lake' }],
  });
  expect(JSON.stringify([summary(), summary(f.a.scope)])).not.toContain('Secret');
  step('undo', f.a.scope);
  step('redo', f.a.scope);
  f.reopen();
  expect(f.call('units.get', { id: right.id })).toMatchObject({
    speakerId: null,
    recipientIds: [id],
  });
});

it('keeps large batches count-only and reports a missing target without partial numbers', () => {
  const { f, summary, save } = setup();
  const speakerId = save(null, { fields: { pseudonym: 'Lake' } });
  const unitIds = [f.a.unit.id];
  for (let i = 0; i < 6; i++) {
    const row = f.call<Unit>('units.create', {
      layerId: f.a.unit.layerId,
      startMs: 1000 + i * 100,
      endMs: 1100 + i * 100,
      text: 'Private',
    });
    unitIds.push(row.id);
  }
  f.call('speakers.assign', { unitIds, speakerId });
  expect(summary(f.a.scope).rows.at(-1)?.people).toMatchObject({ segments: [], segmentCount: 7 });
  f.call('speakers.clear', { unitIds: unitIds.slice(-2) });
  expect(summary(f.a.scope).rows.at(-1)?.people).toMatchObject({
    segments: [6, 7],
    segmentCount: 2,
  });
  f.call('units.delete', { unitId: unitIds.at(-1) });
  expect(summary(f.a.scope).rows.at(-2)?.people).toMatchObject({ segments: [], segmentCount: 2 });
});

it('masks shared material labels throughout proof linking, undo, redo, unlink and cross-scope replay', () => {
  const { f, summary, save, detail, step } = setup();
  const { assetId, get } = linkSharedAsset(f);
  const rename = (displayName: string) => {
    const { asset } = get();
    f.call('assets.patch', {
      assetId,
      assetExpectedRevision: asset.metadata_revision,
      assetExpectedGeneration: asset.lifecycle_generation,
      patch: { displayName },
      operationId: randomUUID(),
    });
  };
  f.db
    .prepare('UPDATE project_assets SET display_name=? WHERE id=?')
    .run('/private/history/secret-name', assetId);
  expect(JSON.stringify(summary())).not.toContain('secret-name');
  rename('Shared clip');
  expect(summary(f.a.scope).rows.at(-1)).toMatchObject({ material: 'Shared clip', renamed: true });
  const evidence = [
    {
      assetId,
      sha256: detail(null).assets.find((a) => a.id === assetId)!.sha256,
      startMs: null,
      endMs: null,
    },
  ];
  const id = save(null, { evidence });
  const masked = () =>
    expect(JSON.stringify([summary(), summary(f.a.scope), summary(f.b.scope)])).not.toMatch(
      /Shared clip|secret-name|Coverage attachment/,
    );
  masked();
  expect(summary().rows.at(-1)?.people?.proof).toEqual('link');
  step('undo');
  masked();
  step('undo');
  masked();
  step('redo');
  step('redo');
  masked();
  save(id, { evidence: [] });
  masked();
  expect(summary().rows.at(-1)?.people?.proof).toEqual('unlink');
  f.reopen();
  expect(detail(id).data.evidence).toEqual([]);
  expect(get().asset.display_name).toBe('Shared clip');
});

it('keeps normalized private fields out of both the identity and code-only fallback', () => {
  const { summary, save } = setup();
  const latest = () => summary().rows.at(-1)?.people?.identities;
  const id = save(null, { fields: { name: 'Étude', pseudonym: 'E\u0301TUDE' } });
  expect(latest()).toEqual([{ code: 'P001' }]);
  for (const fields of [
    { name: 'Private', pseudonym: 'PRIVATE' },
    { email: 'only@example.org', pseudonym: 'only@example.org' },
    { phone: '123-456-7890', pseudonym: '1234567890' },
    { phone: '123-456-7890', pseudonym: '123–456‑7890' },
    { consentNote: 'Keep private', pseudonym: 'KEEP PRIVATE' },
    { notes: { und: 'Not public' }, pseudonym: 'Not public' },
  ]) {
    save(id, { fields });
    expect(latest()).toEqual([{ code: 'P001' }]);
  }
  save(id, {
    fields: { code: 'only@example.org', email: 'only@example.org', accessRights: 'restricted' },
  });
  expect(latest()).toEqual([]);
  expect(JSON.stringify(summary())).not.toContain('only@example.org');
});
