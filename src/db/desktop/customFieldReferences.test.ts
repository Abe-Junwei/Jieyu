import { CUSTOM_FIELD_TARGETS } from './customFieldValidation';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { createDesktopClient } from './client';
import { callDesktopSession } from './desktopCall';
import { openDesktopSession, requireDesktopSession, resetDesktopSessions } from './projectSession';
import { createDefinition } from './customFields';
import { createSpeaker } from './speakers';
import { annotationFixtureFields } from '../../test/desktopAnnotationFixture';
const roots: string[] = [];
afterEach(() => {
  resetDesktopSessions();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-ref-picker-'));
  roots.push(root);
  const { sessionId } = openDesktopSession(root, [root]);
  const db = requireDesktopSession(sessionId).db;
  const client = createDesktopClient({
    desktopCall: async (id, method, input) => callDesktopSession(id, method, input),
  });
  return { root, db, client, sessionId };
}
it('searches every supported reference source read-only, paginates and keeps type restrictions at the registered boundary', async () => {
  const f = fixture();
  const all = createDefinition(f.db, {
    targetType: 'manuscript',
    name: { und: 'Reference' },
    targetTypes: [...CUSTOM_FIELD_TARGETS],
    fieldType: 'ref',
    cardinality: 'one',
  });
  for (let index = 0; index < 63; index++) createSpeaker(f.db, { name: `Speaker ${index}` });
  const restricted = createDefinition(f.db, {
    targetType: 'manuscript',
    name: { und: 'Only speakers' },
    fieldType: 'ref',
    cardinality: 'one',
    targetTypes: ['speaker'],
  });
  const before = readFileSync(join(f.root, 'project.sqlite'));
  f.db.exec('PRAGMA query_only=ON');
  try {
    const whole = await f.client.searchCustomReferences(f.sessionId, {
      definitionId: all.id,
      query: '',
      offset: 0,
    });
    expect(whole.entries.some((row) => row.ref.targetType === 'project')).toBe(true);
    const first = await f.client.searchCustomReferences(f.sessionId, {
      definitionId: restricted.id,
      query: 'Speaker',
      offset: 0,
    });
    expect(first.entries).toHaveLength(50);
    expect(first.next).toBe(50);
    const second = await f.client.searchCustomReferences(f.sessionId, {
      definitionId: restricted.id,
      query: 'Speaker',
      offset: first.next!,
    });
    expect(second.entries).toHaveLength(13);
    expect(second.next).toBeNull();
    expect(new Set([...first.entries, ...second.entries].map((row) => row.ref.targetId)).size).toBe(
      63,
    );
    expect(first.entries.every((row) => row.ref.targetType === 'speaker')).toBe(true);
    expect(
      (
        await f.client.searchCustomReferences(f.sessionId, {
          definitionId: all.id,
          query: "' OR 1=1 --",
          offset: 0,
        })
      ).entries,
    ).toEqual([]);
    expect(() =>
      callDesktopSession(f.sessionId, 'customFields.searchReferences', {
        definitionId: all.id,
        query: '',
        table: 'messages',
      }),
    ).toThrow();
  } finally {
    f.db.exec('PRAGMA query_only=OFF');
  }
  expect(readFileSync(join(f.root, 'project.sqlite')).equals(before)).toBe(true);
});
it('creates with a chosen reference and reads the same identity back after reopen', async () => {
  const f = fixture();
  const fields = annotationFixtureFields(f.db, 'Synthetic');
  const speaker = createSpeaker(f.db, { name: '阿岚' });
  const definition = createDefinition(f.db, {
    targetType: 'manuscript',
    name: { und: 'Speaker' },
    fieldType: 'ref',
    cardinality: 'one',
    required: true,
    targetTypes: ['speaker'],
  });
  const candidates = await f.client.searchCustomReferences(f.sessionId, {
    definitionId: definition.id,
    query: '阿岚',
    offset: 0,
  });
  expect(candidates.entries).toHaveLength(1);
  const selected = candidates.entries[0]!.ref;
  expect(selected.targetId).toBe(speaker.id);
  const created = await f.client.createConfiguredManuscript(f.sessionId, {
    title: { und: 'With reference' },
    mode: 'text',
    assetId: null,
    layerName: { und: 'Text' },
    defaultLanguageId: fields.objectLanguageId,
    objectLanguages: [{ languageId: fields.objectLanguageId, orthographyId: null }],
    workingLanguages: [{ languageId: fields.workingLanguageId, orthographyId: null }],
    newLanguages: [],
    fieldValues: { [definition.id]: selected },
    layerFieldValues: {},
  });
  await f.client.reopen(f.sessionId);
  expect(
    (await f.client.getManuscriptMetadata(f.sessionId, created.manuscript.id)).fieldValues[
      definition.id
    ],
  ).toEqual(selected);
});
