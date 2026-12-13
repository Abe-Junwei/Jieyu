import { expect } from 'vitest';
import { pair } from './historyCoverage.previews';
import { change } from './historyCoverage.layers';
import type { VerifyCoverageEffect } from './historyCoverage.cases';
import type { ContentNote } from './notes';

function notes() {
  const { f, left, right } = pair();
  const read = () => f.call<ContentNote[]>('notes.list', { unitId: left.id });
  const seed = () =>
    f.call<ContentNote[]>('notes.editUnits', {
      unitIds: [left.id],
      action: 'add',
      content: { und: 'before' },
    })[0]!.id;
  return { f, left, right, read, seed };
}
export const coverageScenarios = {
  'notes.editUnits|batch|desktop:call': (verify) => {
    const { f, left, right } = notes(),
      unitIds = [left.id, right.id],
      content = { und: 'check' };
    const read = () =>
      unitIds.map((unitId) =>
        f.call<ContentNote[]>('notes.list', { unitId }).map((n) => n.content),
      );
    const c = change(
      f,
      { unitIds, action: 'add', textLayerId: left.layerId, content },
      read,
      [[content], [content]],
      'notes',
    );
    const created = verify(c.effect) as ContentNote[];
    expect(created.map((n) => n.unitTextId)).toEqual([left.textId, right.textId]);
    c.replay(() => f.call('notes.editUnits', c.effect.input));
    expect(unitIds.map((unitId) => f.call<ContentNote[]>('notes.list', { unitId })[0]!.id)).toEqual(
      created.map((n) => n.id),
    );
  },
  'notes.editUnits|update|desktop:call': (verify) => {
    const { f, left, read, seed } = notes(),
      noteId = seed(),
      content = { und: 'after' };
    const c = change(
      f,
      { unitIds: [left.id], noteId, action: 'update', content },
      () => read().map((n) => n.content),
      [content],
      'notes',
    );
    expect(verify(c.effect)).toMatchObject([{ id: noteId, content }]);
    c.replay(() => f.call('notes.editUnits', c.effect.input));
  },
  'notes.editUnits|delete|desktop:call': (verify) => {
    const { f, left, read, seed } = notes(),
      noteId = seed();
    const c = change(
      f,
      { unitIds: [left.id], noteId, action: 'delete' },
      () => read().map((n) => n.id),
      [],
      'notes',
    );
    expect(verify(c.effect)).toEqual([]);
    c.replay(() => f.call('notes.editUnits', c.effect.input));
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
