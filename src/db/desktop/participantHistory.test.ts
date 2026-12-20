import { withEditReceipt } from './editReceipts';
import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { requireDefinition, type CustomFieldDefinition } from './customFields';
import type { ParticipantDetail } from './participantTypes';
import { readProfile } from './speakers';

function setup() {
  const f = fixture();
  const definition = f.call<CustomFieldDefinition>('customFields.createDefinition', {
    targetType: 'speaker',
    name: { und: 'Status' },
    fieldType: 'select',
    options: [{ label: { und: 'One' } }],
    operationId: randomUUID(),
  });
  const field = () => requireDefinition(f.db, definition.id);
  const add = (name: string) =>
    f.call('customFields.addOption', {
      definitionId: definition.id,
      expectedRevision: field().revision,
      label: { und: name },
      operationId: randomUUID(),
    });
  const get = (id: string | null) => f.call<ParticipantDetail>('participants.detail', { id });
  const save = (id: string | null, name: string, option?: string) => {
    const { basis, data } = get(id);
    return f.call<{ id: string }>('participants.save', {
      operationId: randomUUID(),
      basis,
      id,
      action: 'save',
      data: {
        ...data,
        fields: { name },
        fieldValues: option !== undefined ? { [definition.id]: option } : {},
      },
    }).id;
  };
  const step = (direction: 'undo' | 'redo') =>
    f.call('history.' + direction, f.request(f.projectScope, direction, randomUUID()));
  const drift = () =>
    f.db
      .prepare('UPDATE custom_field_definitions SET revision=revision+1 WHERE id=?')
      .run(definition.id);
  return { f, get, save, add, field, drift, undo: () => step('undo'), redo: () => step('redo') };
}

it.each(['create', 'edit'])(
  'replays participant %s after an option change in both directions, then reopens',
  (mode) => {
    const { f, get, save, field, add, undo, redo } = setup();
    const before = mode === 'edit' ? save(null, 'Before') : null;
    const one = field().options[0]!.id;
    const id = save(before, 'After', one);
    const after = get(id).data;
    expect(after.fieldValues).toEqual({ [field().id]: one });
    add('Two');
    const options = field().options;
    for (let round = 0; round < 2; round++) {
      const revision = field().revision;
      undo();
      expect(field().revision).toBe(revision + 1);
      expect(field().options).toEqual([options[0]]);
      expect(get(id).data).toEqual(after);
      undo();
      if (before === null) expect(readProfile(f.db, id)).toBeNull();
      else expect(get(id).data).toMatchObject({ fields: { name: 'Before' }, fieldValues: {} });
      redo();
      expect(get(id).data).toEqual(after);
      redo();
      expect(field().revision).toBe(revision + 2);
      expect(field().options).toEqual(options);
    }
    f.reopen();
    expect(get(id).data).toEqual(after);
    expect(field().options).toEqual(options);
  },
);

it('propagates only through participant frames with the restored definition revision', () => {
  const { save, field, add, undo, redo, get } = setup();
  const one = field().options[0]!.id;
  const first = save(null, 'A', one);
  const second = save(null, 'B', one);
  add('Two');
  const two = field().options[1]!.id;
  save(first, 'Next', two);
  add('Three');
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < 5; i++) undo();
    for (let i = 0; i < 5; i++) redo();
    expect(get(first).data.fieldValues).toEqual({ [field().id]: two });
    expect(get(second).data.fieldValues).toEqual({ [field().id]: one });
    expect(field().options).toHaveLength(3);
  }
});

it.each(['prior', 'later'])(
  'rejects %s out-of-history definition changes and leaves the blocked step intact',
  (when) => {
    const { f, get, save, field, add, undo, drift } = setup();
    const id = save(null, 'A', field().options[0]!.id);
    const data = get(id).data;
    if (when === 'prior') drift();
    add('Two');
    if (when === 'later') drift();
    else undo();
    const history = f.histories(),
      definition = field();
    expect(undo).toThrow(/is stale/);
    expect(f.histories()).toEqual(history);
    expect(field()).toEqual(definition);
    expect(get(id).data).toEqual(data);
  },
);

it.each(['edit', 'delete'])(
  'restores an older legitimately incomplete profile on undo of %s without allowing incomplete new writes',
  (action) => {
    const { f, get, save, field, undo, redo } = setup();
    const id = save(null, 'Before', field().options[0]!.id);
    const initial = get(id).data;
    const required = f.call<CustomFieldDefinition>('customFields.createDefinition', {
      targetType: 'speaker',
      name: { und: 'Required' },
      fieldType: 'text',
      required: true,
      operationId: randomUUID(),
    });
    const { basis, data } = get(id);
    expect(() => save(null, 'Missing')).toThrow(/required field/);
    expect(() => save(id, 'Changed', field().options[0]!.id)).toThrow(/required field/);
    expect(() => save(id, 'Before', field().options[0]!.id)).toThrow(/required field/);
    if (action !== 'edit')
      f.call('participants.save', { id, basis, action, operationId: randomUUID() });
    else
      f.call('participants.save', {
        id,
        basis,
        action: 'save',
        data: {
          ...data,
          fields: { name: 'After' },
          fieldValues: { ...data.fieldValues, [required.id]: 'one' },
        },
        operationId: randomUUID(),
      });
    undo();
    expect(get(id).data).toEqual(initial);
    redo();
    if (action === 'delete') expect(readProfile(f.db, id)).toBeNull();
    else expect(get(id).data.fieldValues).toEqual({ ...initial.fieldValues, [required.id]: 'one' });
    undo();
    f.reopen();
    expect(get(id).data).toEqual(initial);
  },
);

it('keeps original nonempty strings, display code and language detail when changing only a phone', () => {
  const { f, get } = setup();
  const initial = get(null);
  const fields = { code: ' P035 ', name: '  First  ', origin: ' Place ' };
  const languages = [
    {
      id: 'lang',
      languageId: null,
      externalLabel: ' Dialect ',
      relationship: null,
      fromChildhood: true,
      acquiredAge: null,
      proficiency: null,
      frequency: null,
      contexts: null,
      listening: null,
      speaking: null,
      reading: null,
      writing: null,
    },
  ];
  const { id } = f.call<{ id: string }>('participants.save', {
    id: null,
    basis: initial.basis,
    action: 'save',
    operationId: randomUUID(),
    data: { ...initial.data, fields, languages },
  });
  const { data, basis } = get(id);
  f.call('participants.save', {
    id,
    basis,
    action: 'save',
    operationId: randomUUID(),
    data: { ...data, fields: { ...data.fields, phone: '123' } },
  });
  f.reopen();
  expect(get(id).data).toMatchObject({ fields: { ...fields, phone: '123' }, languages });
});

it('blocks restoration if a missing required definition changed since deletion', () => {
  const { f, get, save, undo } = setup();
  const id = save(null, 'Before');
  const required = f.call<CustomFieldDefinition>('customFields.createDefinition', {
    targetType: 'speaker',
    name: { und: 'Required' },
    fieldType: 'text',
    required: true,
    operationId: randomUUID(),
  });
  const { basis } = get(id);
  f.call('participants.save', { id, basis, action: 'delete', operationId: randomUUID() });
  f.db
    .prepare('UPDATE custom_field_definitions SET revision=revision+1 WHERE id=?')
    .run(required.id);
  const stack = f.histories();
  expect(undo).toThrow('participant is stale');
  expect(readProfile(f.db, id)).toBeNull();
  expect(f.histories()).toEqual(stack);
});

it('restores exact profile values through legacy field edits and two complete replay cycles', () => {
  const f = fixture();
  const detail = (id: string | null) => f.call<ParticipantDetail>('participants.detail', { id });
  const { basis, data } = detail(null);
  const fields = { name: '  Alice  ', notes: { zh: ' A ', en: 'B' }, consentStatus: 'withdrawn' };
  const { id } = f.call<{ id: string }>('participants.save', {
    id: null,
    basis,
    operationId: randomUUID(),
    action: 'save',
    data: { ...data, fields },
  });
  expect(f.call('speakers.list')).toMatchObject([{ id, name: 'P001' }]);
  f.call('speakers.patch', {
    id,
    operationId: randomUUID(),
    name: { expectedRevision: 0, value: 'Bob' },
    notes: { expectedRevision: 0, value: { en: 'C' } },
  });
  const step = (direction: 'undo' | 'redo') =>
    f.call('history.' + direction, f.request(f.projectScope, direction, randomUUID()));
  for (let n = 0; n < 2; n++) {
    step('undo');
    expect(detail(id).data.fields).toMatchObject(fields);
    step('undo');
    expect(f.call('participants.directory')).toEqual([]);
    step('redo');
    step('redo');
    expect(detail(id).data.fields.name).toBe('Bob');
  }
  step('undo');
  f.reopen();
  expect(detail(id).data.fields).toMatchObject(fields);
  expect(f.call('speakers.list')).toMatchObject([{ id, name: 'P001' }]);
});

it('projects a legacy missing membership as no roles, preserving its storage through edits and role replay', () => {
  const { f, get, save, undo, redo } = setup();
  const id = save(null, 'Sam');
  const roleRow = () => readProfile(f.db, id)?.projectRoles;
  const old = { id, basis: get(id).basis, operationId: 'retired', action: 'remove' };
  withEditReceipt(
    f.db,
    {
      operationId: old.operationId,
      kind: 'participantSave',
      payload: old,
      manuscriptId: () => null,
    },
    () => {
      f.db.prepare('DELETE FROM project_members WHERE person_id=?').run(id);
      return { id };
    },
  );
  f.reopen();
  expect(get(id).data.projectRoles).toEqual([]);
  expect(roleRow()).toBeNull();
  const inspect = (payload: object) =>
    f.call('units.inspectEdit', { kind: 'participantSave', operationId: old.operationId, payload });
  expect(inspect(old)).toEqual({ status: 'committed', result: { id } });
  expect(inspect({ ...old, basis: 'different' })).toEqual({ status: 'conflict' });
  const history = f.histories();
  const { basis, data } = get(id);
  for (const input of [
    old,
    { ...old, basis, operationId: 'reject-remove' },
    {
      id,
      basis,
      action: 'save',
      operationId: 'reject-null',
      data: { ...data, projectRoles: null },
    },
  ])
    expect(() => f.call('participants.save', input)).toThrow('participant profile is invalid');
  const patch = { id, operationId: 'patch', projectRoles: { expectedRevision: 0, value: null } };
  expect(() => f.call('speakers.patch', patch)).toThrow(/projectRoles/);
  f.call('participants.save', { id, basis, action: 'save', operationId: 'no-op', data });
  f.call('speakers.patch', { ...patch, projectRoles: { ...patch.projectRoles, value: [] } });
  expect(f.histories()).toEqual(history);
  expect(roleRow()).toBeNull();
  expect(
    f.db.prepare("SELECT 1 FROM edit_receipts WHERE operation_id LIKE 'reject-%'").get(),
  ).toBeUndefined();
  save(id, 'Sam edited');
  undo();
  expect(get(id).data).toEqual(data);
  redo();
  f.reopen();
  expect(roleRow()).toBeNull();
  const edited = get(id);
  expect(edited.data).toMatchObject({ fields: { name: 'Sam edited' }, projectRoles: [] });
  f.call('participants.save', {
    id,
    action: 'save',
    basis: edited.basis,
    operationId: randomUUID(),
    data: { ...edited.data, projectRoles: ['speaker'] },
  });
  expect(get(id).data.projectRoles).toEqual(['speaker']);
  undo();
  expect(get(id).data).toEqual(edited.data);
  expect(roleRow()).toBeNull();
  redo();
  f.reopen();
  expect(get(id).data.projectRoles).toEqual(['speaker']);
});
