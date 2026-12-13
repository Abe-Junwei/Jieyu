import { captureCoverage } from './historyCoverage.cases';
import type { HistoryScope } from './sessionHistory';
import { expect } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { readEffect } from './historyCoverage.queries';
import type { VerifyCoverageEffect } from './historyCoverage.cases';

const entry = {
  headword: 'Alpha',
  senses: [
    { id: 'one', definitions: [{ text: 'First' }] },
    { id: 'two', definitions: [{ text: 'Second' }] },
  ],
};
const lexemeId = 'alpha-entry',
  senseId = 'one';
function word() {
  const f = fixture();
  const saved = f.call('lexicon.saveEntry', { id: lexemeId, entry });
  return { f, saved };
}
function linked() {
  const { f } = word(),
    unitId = f.a.unit.id;
  const tokenId = f.call<{ id: string }[]>('analysis.segmentWords', { unitId })[0]!.id;
  const link = { tokenId, lexemeId, senseId };
  f.call('lexicon.replaceTokenLink', link);
  return { f, unitId, link };
}
function edit<T>(
  f: ReturnType<typeof fixture>,
  params: object,
  read: () => T,
  value: T,
  scopes: HistoryScope[] = [f.projectScope],
) {
  const before = read(),
    operationId = 'lex-edit',
    input = { ...params, operationId },
    capture = () => captureCoverage(f.db, read(), f.histories());
  expect(before).not.toEqual(value);
  return {
    effect: {
      input,
      capture,
      db: f.db,
      sessionId: f.sessionId,
      expected: { value, scopes, kind: 'lexicon', operationId },
    },
    check(retry: () => unknown) {
      const saved = capture();
      retry();
      expect(capture()).toEqual(saved);
      f.call('history.undo', f.request(scopes.at(-1)!, 'undo', 'undo-lex'));
      expect(read()).toEqual(before);
      f.call('history.redo', f.request(scopes[0]!, 'redo', 'redo-lex'));
      expect(read()).toEqual(value);
      f.reopen();
      expect(read()).toEqual(value);
    },
  };
}
function token() {
  const { f } = word(),
    unitId = f.a.unit.id;
  const tokenId = f.call<{ id: string }[]>('analysis.segmentWords', { unitId })[0]!.id;
  return { f, unitId, tokenId };
}
function links(f: ReturnType<typeof fixture>) {
  return f.call<{ senseId: string; headword: string }[]>('lexicon.listTokenLinks', {
    unitId: f.a.unit.id,
  });
}
export const coverageScenarios = {
  'lexicon.saveEntry|new|desktop:call': (verify) => {
    const f = fixture();
    const c = edit(
      f,
      { id: lexemeId, entry },
      () => f.call('lexicon.getEntry', { id: lexemeId }) !== null,
      true,
    );
    const result = verify(c.effect);
    expect(result).toMatchObject({ id: lexemeId });
    c.check(() => f.call('lexicon.saveEntry', c.effect.input));
    expect(f.call('lexicon.getEntry', { id: lexemeId })).toEqual(result);
  },
  'lexicon.removeSense|free|desktop:call': (verify) => {
    const { f } = word();
    const c = edit(
      f,
      { lexemeId, senseId },
      () =>
        f.call<{ entry: { senses: unknown[] } }>('lexicon.getEntry', { id: lexemeId }).entry.senses
          .length,
      1,
    );
    expect(verify(c.effect)).toMatchObject({ id: lexemeId });
    c.check(() => f.call('lexicon.removeSense', c.effect.input));
  },
  'notes.saveLexeme|sense|desktop:call': (verify) => {
    const { f } = word();
    const c = edit(
      f,
      { lexemeId, senseId, content: { und: 'Comment' } },
      () => f.call<unknown[]>('notes.listLexeme', { lexemeId }).length,
      1,
    );
    const note = verify(c.effect);
    expect(note).toBeDefined();
    c.check(() => f.call('notes.saveLexeme', c.effect.input));
    expect(f.call('notes.listLexeme', { lexemeId })).toEqual([note]);
  },
  'lexicon.linkSense|token|desktop:call': (verify) => {
    const { f, tokenId } = token();
    const c = edit(
      f,
      { lexemeId, senseId, targetType: 'token', targetId: tokenId },
      () => links(f)[0]?.senseId,
      senseId,
      [f.a.scope],
    );
    expect(verify(c.effect)).toMatchObject({ senseId });
    c.check(() => f.call('lexicon.linkSense', c.effect.input));
  },
  'lexicon.replaceTokenLink|existing|desktop:call': (verify) => {
    const { f, link } = linked();
    const c = edit(f, { ...link, senseId: 'two' }, () => links(f)[0]?.senseId, 'two', [f.a.scope]);
    expect(verify(c.effect)).toMatchObject({ senseId: 'two' });
    c.check(() => f.call('lexicon.replaceTokenLink', c.effect.input));
  },
  'lexicon.clearTokenLink|existing|desktop:call': (verify) => {
    const { f, link } = linked();
    const c = edit(f, { tokenId: link.tokenId }, () => links(f).length, 0, [f.a.scope]);
    expect(verify(c.effect)).toEqual([]);
    c.check(() => f.call('lexicon.clearTokenLink', c.effect.input));
  },
  'lexicon.saveEntry|linked|desktop:call': (verify) => {
    const { f, tokenId } = token();
    const c = edit(
      f,
      {
        id: 'linked-entry',
        entry: { ...entry, headword: 'Beta' },
        link: { targetType: 'token', targetId: tokenId, senseId },
      },
      () => [f.call('lexicon.getEntry', { id: 'linked-entry' }) !== null, links(f)[0]?.headword],
      [true, 'Beta'],
      [f.projectScope, f.a.scope],
    );
    expect(verify(c.effect)).toMatchObject({ id: 'linked-entry' });
    c.check(() => f.call('lexicon.saveEntry', c.effect.input));
  },
  'lexicon.createLinkedEntry|combined|desktop:call': (verify) => {
    const { f, tokenId } = token();
    const c = edit(
      f,
      { targetId: tokenId, headword: 'Beta', translation: 'Second' },
      () => [f.call<unknown[]>('lexicon.listLinkCandidates').length, links(f)[0]?.headword],
      [2, 'Beta'],
      [f.projectScope, f.a.scope],
    );
    expect(verify(c.effect)).toMatchObject({ headword: 'Beta' });
    c.check(() => f.call('lexicon.createLinkedEntry', c.effect.input));
  },

  'lexicon.getEntry|entry|desktop:call': (verify) => {
    const { f, saved } = word();
    expect(verify(readEffect(f, { id: lexemeId }))).toEqual(saved);
    expect(f.call('lexicon.getEntry', { id: 'missing' })).toBeNull();
  },
  'lexicon.listLinkCandidates|entry|desktop:call': (verify) => {
    const { f } = word();
    expect(verify(readEffect(f))).toMatchObject([{ id: lexemeId, headword: 'Alpha' }]);
    expect(f.call('lexicon.listTokenLinks', { unitId: f.a.unit.id })).toEqual([]);
  },
  'lexicon.matchLink|folded|desktop:call': (verify) => {
    const { f } = word();
    expect(verify(readEffect(f, { query: 'alpha' }))).toMatchObject({
      id: lexemeId,
      headword: 'Alpha',
    });
    expect(() => f.call('lexicon.matchLink', { query: 'alp' })).toThrow('no match');
  },
  'lexicon.listTokenLinks|token|desktop:call': (verify) => {
    const { f, unitId, link } = linked();
    expect(verify(readEffect(f, { unitId }))).toMatchObject([link]);
    expect(f.call('lexicon.listTokenLinks', { unitId: f.b.unit.id })).toEqual([]);
  },
  'notes.listLexeme|sense|desktop:call': (verify) => {
    const { f } = word(),
      note = f.call('notes.saveLexeme', { lexemeId, senseId, content: { und: 'Meaning' } });
    expect(verify(readEffect(f, { lexemeId }))).toEqual([note]);
    expect(f.call('lexicon.listTokenLinks', { unitId: f.a.unit.id })).toEqual([]);
  },
  'corpus.query|text|desktop:call': (verify) => {
    const f = fixture();
    expect(verify(readEffect(f, { text: 'A', limit: 10 }))).toMatchObject({
      items: [{ unitId: f.a.unit.id, text: 'A' }],
      hasMore: false,
    });
    expect(f.call('corpus.query', { text: 'absent', limit: 10 })).toMatchObject({ items: [] });
  },
  'references.listLinks|token|desktop:call': (verify) => {
    const { f, unitId, link } = linked();
    expect(verify(readEffect(f))).toMatchObject([{ targetId: link.tokenId, lexemeId, senseId }]);
    expect(f.call('lexicon.listTokenLinks', { unitId })).toMatchObject([link]);
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
