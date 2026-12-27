import { expect, it } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { ensureProjectLanguage } from './catalog';
import type { LanguageRemoval } from './languageRemoval';
import type { MetadataLanguageUse } from './metadataSnapshot';
import { formalLanguageUses } from './formalLanguageUses';
import { InvalidReadScope } from './formalRead';
import { closeDesktopSession } from './projectSession';
import { withReadOnlyProject } from './readOnlyProject';

const uses = 'metadata.languageUses';
const removal = 'metadata.languageRemoval';
const languageId = 'synthetic-fixture-language';

it('checks role-specific references and multi-language impact against the reopened desktop', () => {
  const f = fixture();
  const other = ensureProjectLanguage(f.db, {
    id: 'other',
    name: { und: 'Other' },
    sourceType: 'user-custom',
  });
  const manuscriptId = f.a.scope.slice(11);
  const layerId = f.a.unit.layerId;
  f.reopen();
  const changed = {
    objectLanguages: [{ languageId: other.id, orthographyId: null }],
    workingLanguages: [{ languageId, orthographyId: null }],
  };
  const project = f.call<MetadataLanguageUse[]>(uses, {
    kind: 'project',
    id: f.projectScope.slice(8),
    ...changed,
  });
  const manuscript = f.call<MetadataLanguageUse[]>(uses, {
    kind: 'manuscript',
    id: manuscriptId,
    ...changed,
  });
  expect(manuscript).toEqual([
    { languageId, role: 'object', manuscriptTitle: { und: 'A' }, layerName: { und: 'Text' } },
  ]);
  const ids = [languageId, other.id];
  const desktop = f.call<LanguageRemoval[]>(removal, { ids });
  closeDesktopSession(f.sessionId);
  withReadOnlyProject(f.folder, (db) => {
    const request = { ids: languageId, role: 'object' };
    const counts = formalLanguageUses(db, uses, request);
    expect(counts).toMatchObject(
      project.map(({ languageId, role, manuscriptCount }) => ({
        languageId,
        role,
        manuscriptCount,
      })),
    );
    expect(counts).toHaveLength(1);
    const rows = formalLanguageUses(db, uses, { ...request, manuscriptId });
    expect(rows).toEqual([{ languageId, role: 'object', manuscriptId, layerId }]);
    expect(formalLanguageUses(db, uses, { ...request, manuscriptId, role: 'working' })).toEqual([]);
    const previews = formalLanguageUses(db, removal, { ids: ids.join(',') });
    expect(previews).toMatchObject(
      desktop.map(({ id, uses }) => ({
        id,
        uses: uses.map(({ kind, blocked, replacement }) => ({
          kind,
          blocked,
          hasReplacement: replacement !== undefined,
        })),
      })),
    );
    expect(JSON.stringify(previews)).not.toContain('token');
    expect(JSON.stringify([rows, counts, previews])).not.toMatch(
      /layerName|manuscriptTitle|"name"/,
    );
  });
});

it('retains the blocking reason and count but not recycled IDs or labels', () => {
  const f = fixture();
  const manuscriptId = [f.a, f.b, f.c].map((m) => m.scope.slice(11)).sort()[0]!;
  f.db
    .prepare(
      "UPDATE manuscripts SET deleted_at='2025-01-01',retain_until='2025-02-01',title_json=? WHERE id=?",
    )
    .run(JSON.stringify({ und: 'private-trash' }), manuscriptId);
  const preview = formalLanguageUses(f.db, removal, { ids: languageId });
  expect(preview).toMatchObject([
    { uses: expect.arrayContaining([expect.objectContaining({ reason: 'trash', blocked: true })]) },
  ]);
  const counts = formalLanguageUses(f.db, uses, { ids: languageId, role: 'object' });
  expect(counts).toEqual([{ languageId, role: 'object', manuscriptCount: 3 }]);
  expect(JSON.stringify(preview)).not.toContain(manuscriptId);
  expect(JSON.stringify(preview)).not.toContain('private-trash');
  expect(() => formalLanguageUses(f.db, uses, { ids: languageId, manuscriptId })).toThrow(
    InvalidReadScope,
  );
});
it('fails closed for missing, duplicate, foreign and over-scoped requests', () => {
  const { db } = fixture();
  const reject = (command: string, args: Record<string, string>) =>
    expect(() => formalLanguageUses(db, command, args)).toThrow(InvalidReadScope);
  for (const command of [uses, removal]) {
    reject(command, {});
    reject(command, { ids: languageId + ',' + languageId });
    reject(command, { ids: 'foreign' });
    reject(command, { ids: languageId + ',' });
    reject(command, { ids: languageId, token: 'confirm' });
  }
  reject(removal, { ids: languageId, role: 'object' });
  reject(uses, { ids: languageId, role: 'invalid' });
  reject(uses, { ids: languageId, manuscriptId: 'foreign' });
  reject('metadata.update', { ids: languageId });
});
