import { readStoredFieldValue } from './customFields';
import { expect } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { edit } from './historyCoverage.edit';
import type { VerifyCoverageEffect } from './historyCoverage.cases';
import type { ContentNote } from './notes';

function note(project = false) {
  const f = fixture();
  const input = {
    id: 'note-id',
    anchor: project ? { kind: 'project' } : { kind: 'unit', unitId: f.a.unit.id },
    content: { und: 'before' },
  };
  const read = () =>
    f.call<ContentNote[]>('notes.list', {}).find((n) => n.id === input.id)?.content.und ?? null;
  return { f, input, read };
}
export const coverageScenarios = {
  'notes.create|project|desktop:call': (verify) => {
    const { f, input, read } = note(true);
    const c = edit(f, input, read, 'before', [f.projectScope], 'notes');
    expect(verify(c.effect)).toMatchObject({ id: input.id, manuscriptId: null });
    c.check(() => f.call('notes.create', c.effect.input));
  },
  'notes.update|unit|desktop:call': (verify) => {
    const { f, input, read } = note();
    f.call('notes.create', input);
    const c = edit(
      f,
      { id: input.id, content: { und: 'after' } },
      read,
      'after',
      [f.a.scope],
      'notes',
    );
    expect(verify(c.effect)).toMatchObject({ id: input.id, content: { und: 'after' } });
    c.check(() => f.call('notes.update', c.effect.input));
  },
  'notes.delete|unit|desktop:call': (verify) => {
    const { f, input, read } = note();
    const field = f.call<{ id: string }>('customFields.createDefinition', {
      targetType: 'note',
      name: { und: 'Code' },
      fieldType: 'text',
      required: true,
    });
    f.call('notes.create', { ...input, fieldValues: { [field.id]: 'kept' } });
    const snapshot = () => [read(), readStoredFieldValue(f.db, field.id, 'note', input.id)];
    expect(snapshot()).toEqual(['before', 'kept']);
    const c = edit(f, { id: input.id }, snapshot, [null, null], [f.a.scope], 'notes');
    expect(verify(c.effect)).toEqual({ id: input.id });
    c.check(() => f.call('notes.delete', c.effect.input));
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
