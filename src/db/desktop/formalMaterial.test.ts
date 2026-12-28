import { expect, it } from 'vitest';
import { formalMaterial } from './formalMaterial';
import { InvalidReadScope } from './formalRead';
import { fixture } from './historyCoverage.fixture';
import { closeDesktopSession } from './projectSession';
import { withReadOnlyProject } from './readOnlyProject';
import type { MaterialOptions } from './materialTypes';

const command = 'material.options';
it('reopens formal terms, timeline and source options in desktop order', () => {
  const f = fixture();
  const manuscript = { kind: 'manuscript', id: f.a.scope.slice(11) };
  const { id: personId } = f.call<{ id: string }>('speakers.create', {
    name: 'private-name',
    operationId: 'speaker',
  });
  f.db.prepare('UPDATE units SET speaker_id=? WHERE id=?').run(personId, f.a.unit.id);
  f.db.exec(
    "INSERT INTO participant_terms(id,kind,label,name_key) VALUES ('story','genre','Story','story'),('tag','keyword','Tag','tag')",
  );
  f.reopen();
  const expected = f.call<MaterialOptions>(command, manuscript);
  expect(expected.timeline).toEqual([{ personId, roles: ['speaker'] }]);
  const asset = { kind: 'asset', id: expected.source!.assetId };
  const original = f.call<MaterialOptions>(command, asset);
  closeDesktopSession(f.sessionId);
  withReadOnlyProject(f.folder, (db) => {
    const rows = formalMaterial(db, command, manuscript);
    expect(rows).toHaveLength(1);
    expect(rows).toEqual([{ ...manuscript, ...expected }]);
    expect(rows[0]!.terms.map((t) => t.id)).toEqual(
      expect.arrayContaining(['story', 'tag', 'speaker']),
    );
    expect(formalMaterial(db, command, asset)).toEqual([{ ...asset, ...original }]);
    expect(JSON.stringify(rows)).not.toMatch(/private-name|audio.wav|relpath|sha256/);
  });
});
it('rejects protected assets and hides their source relationships', () => {
  const f = fixture();
  const scope = { kind: 'manuscript', id: f.a.scope.slice(11) };
  const assetId = f.call<MaterialOptions>(command, scope).source!.assetId;
  f.db
    .prepare("INSERT INTO asset_sensitivity(asset_id,category) VALUES(?,'identity')")
    .run(assetId);
  const rows = formalMaterial(f.db, command, scope);
  expect(rows).toMatchObject([{ source: null, sourceError: true }]);
  expect(JSON.stringify(rows)).not.toContain(assetId);
  for (const args of [
    { kind: 'asset', id: assetId },
    { ...scope, kind: 'other' },
    { ...scope, id: 'missing' },
    { ...scope, id: scope.id + '\0' },
    { ...scope, extra: 'invalid' },
  ]) {
    expect(() => formalMaterial(f.db, command, args)).toThrow(InvalidReadScope);
  }
});
