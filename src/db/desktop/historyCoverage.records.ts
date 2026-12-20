import { expect } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { edit } from './historyCoverage.edit';
import { createBibliographyEntry, getBibliographyEntry } from './bibliography';
import type { VerifyCoverageEffect } from './historyCoverage.cases';

const source = { label: 'Alpha', externalId: 'A' };
function sources(f: ReturnType<typeof fixture>) {
  return (
    f.db.prepare('SELECT label FROM sources WHERE external_id=?').all('A') as { label: string }[]
  ).map((row) => row.label);
}
function conversation(f: ReturnType<typeof fixture>) {
  const { id: conversationId } = f.call<{ id: string }>('conversations.create', {
    title: 'Conversation',
  });
  const read = () =>
    f.call<{ body: string }[]>('messages.list', { conversationId }).map((m) => m.body);
  const append = (body: string) =>
    f.call<{ id: string }>('messages.append', { conversationId, body, role: 'user' }).id;
  return { conversationId, read, append };
}
export const coverageScenarios = {
  'sources.create|project|desktop:call': (verify) => {
    const f = fixture();
    const c = edit(f, source, () => sources(f), ['Alpha'], [f.projectScope], 'projectRecord');
    expect(verify(c.effect)).toMatchObject({ label: 'Alpha' });
    c.check(() => f.call('sources.create', c.effect.input));
  },
  'sources.patch|project|desktop:call': (verify) => {
    const f = fixture();
    const { id } = f.call<{ id: string }>('sources.create', source);
    const c = edit(
      f,
      { id, label: { expectedRevision: 0, value: 'Beta' } },
      () => sources(f),
      ['Beta'],
      [f.projectScope],
      'projectRecord',
    );
    expect(verify(c.effect)).toMatchObject({ label: 'Beta' });
    c.check(() => f.call('sources.patch', c.effect.input));
  },
  'conversations.create|project|desktop:call': (verify) => {
    const f = fixture();
    const c = edit(
      f,
      { title: 'First' },
      () => f.call<{ title: string }[]>('conversations.list').map((c) => c.title),
      ['First'],
      [f.projectScope],
      'projectRecord',
    );
    expect(verify(c.effect)).toMatchObject({ title: 'First' });
    c.check(() => f.call('conversations.create', c.effect.input));
  },
  'conversations.patch|project|desktop:call': (verify) => {
    const f = fixture();
    const { conversationId: id } = conversation(f);
    const c = edit(
      f,
      { id, title: { expectedRevision: 0, value: 'Second' } },
      () => f.call<{ title: string }[]>('conversations.list').map((c) => c.title),
      ['Second'],
      [f.projectScope],
      'projectRecord',
    );
    expect(verify(c.effect)).toMatchObject({ title: 'Second' });
    c.check(() => f.call('conversations.patch', c.effect.input));
  },
  'messages.append|project|desktop:call': (verify) => {
    const f = fixture();
    const { conversationId, read } = conversation(f);
    const c = edit(
      f,
      { conversationId, role: 'user', body: 'First' },
      read,
      ['First'],
      [f.projectScope],
      'projectRecord',
    );
    expect(verify(c.effect)).toMatchObject({ body: 'First' });
    c.check(() => f.call('messages.append', c.effect.input));
  },
  'messages.update|project|desktop:call': (verify) => {
    const f = fixture();
    const { append, read } = conversation(f);
    const id = append('First');
    const c = edit(f, { id, body: 'Second' }, read, ['Second'], [f.projectScope], 'projectRecord');
    expect(verify(c.effect)).toMatchObject({ body: 'Second' });
    c.check(() => f.call('messages.update', c.effect.input));
  },
  'messages.clear|project|desktop:call': (verify) => {
    const f = fixture();
    const { conversationId, append, read } = conversation(f);
    append('First');
    append('Second');
    expect(read()).toEqual(['First', 'Second']);
    const c = edit(f, { conversationId }, read, [], [f.projectScope], 'projectRecord');
    expect(verify(c.effect)).toMatchObject({ cleared: 2 });
    c.check(() => f.call('messages.clear', c.effect.input));
  },
  'bibliography.patch|project|desktop:call': (verify) => {
    const f = fixture();
    const { id } = createBibliographyEntry(f.db, 'Original');
    const c = edit(
      f,
      { id, year: { expectedRevision: 0, value: 2019 } },
      () => getBibliographyEntry(f.db, id)?.year,
      2019,
      [f.projectScope],
      'projectRecord',
    );
    expect(verify(c.effect)).toMatchObject({ year: 2019 });
    c.check(() => f.call('bibliography.patch', c.effect.input));
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
