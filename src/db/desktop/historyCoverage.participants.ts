import { expect } from 'vitest';
import type { VerifyCoverageEffect } from './historyCoverage.cases';
import { fixture } from './historyCoverage.fixture';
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

export const coverageScenarios = {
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
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
