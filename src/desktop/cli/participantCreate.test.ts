import { expect, it } from 'vitest';
import Ajv from 'ajv';
import { join } from 'node:path';
import { writeFileSync, readFileSync } from 'node:fs';
import { fixture, tempFolder } from '../../db/desktop/historyCoverage.fixture';
import { closeDesktopSession } from '../../db/desktop/projectSession';
import { createDefinition } from '../../db/desktop/customFields';
import { runCli } from './runCli';
function setup() {
  const f = fixture(),
    userData = tempFolder('profile-'),
    file = join(userData, 'request.json');
  const projectId = f.call<{ id: string }>('project.get').id;
  const field = createDefinition(f.db, {
    targetType: 'speaker',
    fieldType: 'text',
    name: { und: 'Status' },
    required: true,
  });
  const request = {
    projectId,
    operationId: 'person-1',
    fields: {
      name: 'private-name',
      phone: 'private-phone',
      birthDate: '1991-06',
      notes: { und: 'private-note' },
    },
    projectRoles: ['speaker'],
    newRoles: ['TestRole'],
    languages: [
      {
        id: 'external',
        languageId: null,
        externalLabel: 'Local',
        fromChildhood: false,
        acquiredAge: 2,
      },
    ],
    fieldValues: { [field.id]: 'value' },
  };
  const env = { version: '1', userData, logs: userData, systemLocale: 'en-US' };
  const schema = JSON.parse(
    runCli(['schema', 'cli.participantCreate', '--json'], env).stdout,
  ).capability;
  function run(code: number, input: unknown, ...args: string[]) {
    writeFileSync(file, JSON.stringify(input));
    const result = runCli([schema.command, f.folder, '--input', file, '--json', ...args], env);
    expect(result.exitCode, result.stdout.slice(0, 100)).toBe(code);
    expect(result.stdout + result.stderr).not.toMatch(
      /private|request.json|profile-|jieyu-history/,
    );
    const body = JSON.parse(result.stdout);
    if (!code) expect(new Ajv().compile(schema.outputSchema)(body)).toBe(true);
    return body;
  }
  function query(command: string, ...args: string[]) {
    const result = runCli([command, f.folder, ...args, '--json'], env);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).not.toMatch(/private-phone|private-sentinel|path-sentinel|Users/);
    return JSON.parse(result.stdout);
  }
  const detail = (id: string) => query('participants.detail', '--participant', id).items[0];
  const bytes = () => readFileSync(join(f.folder, 'project.sqlite'));
  return { f, schema, request, run, query, detail, bytes };
}
it('previews full ordinary personal data without writes, revalidates, commits once and verifies after reopen', () => {
  const { f, schema, request, run, bytes } = setup();
  expect(new Ajv().compile(schema.inputSchema)(request)).toBe(true);
  run(3, request);
  closeDesktopSession(f.sessionId);
  const before = bytes();
  expect(run(0, request, '--verify').status).toBe('not-submitted');
  const preview = run(0, request);
  expect(preview.status).toBe('preview');
  run(2, { ...request, fields: { name: 'changed' } }, '--confirm', preview.confirmation);
  expect(bytes().equals(before)).toBe(true);
  const { participantId } = run(0, request, '--confirm', preview.confirmation);
  expect(run(0, request, '--verify').participantId).toBe(participantId);
  expect(run(0, request, '--confirm', preview.confirmation).participantId).toBe(participantId);
  expect(run(6, { ...request, fields: { name: 'different' } }).status).toBe('conflict');
  f.reopen();
  expect(f.call('participants.directory')).toHaveLength(1);
  expect(f.call('participants.detail', { id: participantId })).toMatchObject({
    data: {
      fields: request.fields,
      languages: request.languages,
      fieldValues: request.fieldValues,
      projectRoles: expect.arrayContaining(['speaker']),
    },
    roles: expect.arrayContaining([expect.objectContaining({ label: 'TestRole' })]),
  });
  expect(
    f.db.prepare("SELECT count(*) AS n FROM edit_receipts WHERE operation_id='person-1'").get(),
  ).toEqual({ n: 1 });
});
it('refuses consent, proof, access and edit branches, stale tokens, and invalid required fields', () => {
  const { f, request, bytes, run } = setup();
  closeDesktopSession(f.sessionId);
  const before = bytes();
  for (const extra of [
    { fields: { education: 'undocumented' } },
    { fields: { birthYear: 1991 } },
    { fields: { birthDate: '9999' } },
    { fields: { birthDate: '9999-01' } },
    { fields: { birthDate: '9999-12-31' } },
    { fields: { birthDate: '2021-02-29' } },
    { fields: { name: 'bad\u0000' } },
    { languages: [...request.languages, ...request.languages] },
    { fields: { consentStatus: 'given' } },
    { fields: { accessRights: 'open' } },
    { evidence: [{ assetId: 'e' }] },
    { action: 'delete' },
    { id: 'edit' },
    { projectId: 'other' },
  ])
    run(2, { ...request, ...extra });
  run(2, { ...request, fieldValues: {} });
  expect(bytes().equals(before)).toBe(true);
  const plan = run(0, request);
  f.reopen();
  f.call('units.setSkipProcessing', f.input);
  closeDesktopSession(f.sessionId);
  run(2, request, '--confirm', plan.confirmation);
  expect(run(0, request, '--verify').status).toBe('not-submitted');
});

it('accepts anonymous roles with custom fields and preserves literal escape notation', () => {
  const { f, request, run } = setup();
  closeDesktopSession(f.sessionId);
  const anonymous = { ...request, fields: {} };
  const preview = run(0, anonymous);
  const { participantId } = run(0, anonymous, '--confirm', preview.confirmation);
  expect(run(0, anonymous, '--verify').participantId).toBe(participantId);
  const literal = {
    ...request,
    operationId: 'literal',
    newRoles: [],
    fields: { notes: { und: String.raw`literal \u0000 and \ud800` } },
  };
  expect(run(0, literal).status).toBe('preview');
});

it('round-trips language rows in SQLite order for full-width and supplementary identifiers', () => {
  const { f, request, run } = setup();
  closeDesktopSession(f.sessionId);
  const languages = ['💬', 'Ａ'].map((id, index) => ({
    id,
    languageId: null,
    externalLabel: index === 0 ? 'X' : 'Y',
    fromChildhood: true,
    acquiredAge: null,
  }));
  const input = { ...request, languages };
  const { confirmation } = run(0, input);
  const { participantId } = run(0, input, '--confirm', confirmation);
  f.reopen();
  expect(f.call('participants.detail', { id: participantId })).toMatchObject({
    data: { languages: [languages[1], languages[0]] },
  });
});

it('rejects non-identifiers and path-shaped codes in discovery, preview and confirmation', () => {
  const { f, run, request, schema, bytes } = setup();
  closeDesktopSession(f.sessionId);
  const before = bytes(),
    validate = new Ajv().compile(schema.inputSchema);
  const { confirmation } = run(0, request);
  const paths = [
    '/Users/demo/x',
    'C:\\demo\\x',
    '\\\\server\\share',
    'file:demo',
    '路径：/Users/demo/x',
    'see (file:///demo/x)',
    '“/tmp/demo”',
  ];
  for (const id of [...paths, 'a\tb', 'a\u007f', 'a b', 'a\n']) {
    const input = { ...request, languages: [{ ...request.languages[0], id }] };
    run(2, input);
    expect(validate(input)).toBe(false);
    run(2, input, '--confirm', confirmation);
  }
  for (const code of paths) {
    const input = { ...request, fields: { code } };
    run(2, input);
    expect(validate(input)).toBe(false);
  }
  expect(bytes().equals(before)).toBe(true);
});

it('reads Unicode language IDs through the formal detail and omits malformed legacy rows', () => {
  const { f, run, request, schema, detail } = setup();
  closeDesktopSession(f.sessionId);
  const input = {
    ...request,
    languages: ['💬', 'Ａ', '古语-1'].map((id, i) => ({
      ...request.languages[0],
      id,
      externalLabel: 'Label' + i,
    })),
  };
  expect(new Ajv().compile(schema.inputSchema)(input)).toBe(true);
  const { participantId } = run(0, input, '--confirm', run(0, input).confirmation);
  const ids = () => detail(participantId).profile.languages.map((l: { id: string }) => l.id);
  expect(ids()).toEqual(['古语-1', 'Ａ', '💬']);
  f.reopen();
  f.db.prepare("UPDATE person_languages SET id=? WHERE id='Ａ'").run('/Users/path-sentinel/x');
  closeDesktopSession(f.sessionId);
  expect(ids()).toEqual(['古语-1', '💬']);
});

it('rejects unsafe public fields and invalid new language choices before writes', () => {
  const { f, run, request, schema, bytes } = setup();
  closeDesktopSession(f.sessionId);
  const before = bytes(),
    validate = new Ajv().compile(schema.inputSchema);
  const bad = '记录：/Users/private-sentinel/x';
  const choices = 'relationship proficiency frequency listening speaking reading writing'.split(
    ' ',
  );
  for (const extra of [
    ...choices.map((key) => ({ languages: [{ ...request.languages[0], [key]: 'unsupported' }] })),
    { fields: { name: bad } },
    { fields: { pseudonym: bad } },
    { newRoles: [bad] },
    { projectRoles: [bad] },
    { languages: [{ ...request.languages[0], externalLabel: bad }] },
  ]) {
    const input = { ...request, ...extra };
    run(2, input);
    expect(validate(input)).toBe(false);
  }
  expect(bytes().equals(before)).toBe(true);
});

it('reopens all language choices and keeps legacy labels out of paged directory matches', () => {
  const { f, run, request, schema, query, detail } = setup();
  closeDesktopSession(f.sessionId);
  const fields = {
    name: 'Normal',
    address: '/Users/private-sentinel/address',
    phone: 'private-phone',
  };
  const language = {
    ...request.languages[0],
    relationship: 'heritage',
    proficiency: 'advanced',
    frequency: 'weekly',
    listening: 'fluent',
    speaking: 'beginner',
    reading: 'unknown',
    writing: 'inapplicable',
  };
  const input = { ...request, fields, languages: [language] };
  expect(new Ajv().compile(schema.inputSchema)(input)).toBe(true);
  const { participantId } = run(0, input, '--confirm', run(0, input).confirmation);
  const other = { ...input, operationId: 'legacy', newRoles: [], languages: [] };
  const { participantId: legacyId } = run(0, other, '--confirm', run(0, other).confirmation);
  expect(detail(participantId)).toMatchObject({
    name: 'Normal',
    profile: { languages: [{ relationship: 'heritage' }] },
  });
  f.reopen();
  expect(f.call('participants.detail', { id: participantId })).toMatchObject({
    data: { fields, languages: [language] },
  });
  const path = '/Users/private-sentinel/x';
  f.db.prepare('UPDATE speakers SET name=? WHERE id=?').run(path, legacyId);
  f.db
    .prepare(
      "UPDATE person_languages SET relationship='historical',proficiency='historical',external_label=?",
    )
    .run(path);
  f.db.prepare("UPDATE participant_terms SET label=? WHERE label='TestRole'").run(path);
  f.reopen();
  expect(f.call('participants.detail', { id: participantId })).toMatchObject({
    data: { languages: [{ relationship: 'historical', proficiency: 'historical' }] },
  });
  closeDesktopSession(f.sessionId);
  expect(detail(legacyId).name).toBeNull();
  expect(detail(participantId).profile.languages).toMatchObject([
    { relationship: 'historical', externalLabel: null },
  ]);
  const directory = (...args: string[]) => query('participants.directory', ...args);
  const first = directory('--limit', '1');
  expect(first.total).toBe(2);
  const second = directory('--limit', '1', '--cursor', first.nextCursor);
  expect([...first.items, ...second.items].map((row) => row.id).sort()).toEqual(
    [legacyId, participantId].sort(),
  );
  expect(directory('--query', 'private-sentinel')).toMatchObject({
    total: 0,
    nextCursor: null,
    items: [],
  });
  expect(directory('--query', 'Normal').items).toMatchObject([{ id: participantId }]);
});
