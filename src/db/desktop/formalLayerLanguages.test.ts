import { expect, it } from 'vitest';
import type { ConversionOptions, ConversionResult } from '../../types/orthographyConversion';
import { conversionFixture } from './historyCoverage.conversion';
import { fixture } from './historyCoverage.fixture';
import { formalLayerLanguages } from './formalLayerLanguages';
import { InvalidReadScope } from './formalRead';
import { closeDesktopSession } from './projectSession';
import { withReadOnlyProject } from './readOnlyProject';
import { writeTextLanguageRanges, type TextLanguageState } from './textLanguageWrite';
import type { LayerLink } from './layers';

it('matches desktop members, links, conversion directions and confirmed ranges after reopening', () => {
  const { f, input, commit, targetId, bridgeId } = conversionFixture();
  const { manuscriptId, inputLayerId: layerId } = input;
  const scope = { manuscriptId, layerId };
  const { layerId: child } = f.call<ConversionResult>('layers.convert', commit('convert'));
  const unitId = f.a.unit.id;
  const target = { unitId, textLayerId: layerId };
  const { basis, defaultId } = f.call<TextLanguageState>('units.language.get', target);
  f.call('units.language.mark', {
    ...target,
    basis,
    operationId: 'mark',
    start: 0,
    end: 1,
    languageId: defaultId,
  });
  f.reopen();
  const members = f.call('layers.listLanguageMembers', { id: layerId });
  const links = f.call<LayerLink[]>('layers.listLinks', { manuscriptId });
  const options = f.call<ConversionOptions>('layers.conversionOptions', { inputLayerId: layerId });
  const record = f.call<TextLanguageState>('units.language.get', target);
  expect(links).toMatchObject([{ layerId: child, hostLayerId: layerId }]);
  expect(options.directions).toMatchObject([{ bridgeId, targetId, preferred: true }]);
  expect(record.ranges).toMatchObject([
    { start: 0, end: 1, state: 'confirmed', languageId: defaultId },
  ]);
  closeDesktopSession(f.sessionId);
  withReadOnlyProject(f.folder, (db) => {
    const rows = formalLayerLanguages(db, 'layers.listLanguageMembers', scope);
    expect(rows).toEqual(members);
    const edges = formalLayerLanguages(db, 'layers.listLinks', { manuscriptId });
    expect(edges).toEqual(links);
    const [choices] = formalLayerLanguages(db, 'layers.conversionOptions', scope);
    if (!choices || !('directions' in choices)) throw Error('missing conversion options');
    expect(choices.directions).toEqual(options.directions);
    expect(choices.members).toEqual(options.members);
    const [saved] = formalLayerLanguages(db, 'units.language.get', { ...scope, unitId });
    if (!saved || !('ranges' in saved)) throw Error('missing language ranges');
    expect(saved.ranges).toEqual(record.ranges);
    expect(saved).not.toHaveProperty('basis');
    const other = formalLayerLanguages(db, 'units.language.get', {
      manuscriptId,
      layerId: child,
      unitId,
    });
    expect(other).toMatchObject([{ unitLayerId: layerId, textLayerId: child }]);
    const converted = formalLayerLanguages(db, 'layers.conversionOptions', {
      manuscriptId,
      layerId: child,
    });
    expect(converted[0]).not.toHaveProperty('source');
  });
});
it('retains pending ranges and language ids without historical text or editing keys', () => {
  const f = fixture();
  const { id: unitId, layerId } = f.a.unit;
  const { basis, defaultId } = f.call<TextLanguageState>('units.language.get', {
    unitId,
    textLayerId: layerId,
  });
  writeTextLanguageRanges(f.db, basis.baseTextId, layerId, [
    {
      id: 'pending',
      start: 0,
      end: 1,
      state: 'pending',
      reason: 'replacement',
      languageId: null,
      evidence: [
        {
          id: 'private-evidence-id',
          sourceBody: 'private-evidence',
          sourceRangeId: null,
          sourceStartUtf16: 0,
          sourceEndUtf16: 1,
          languageId: defaultId,
          wasExplicit: true,
        },
      ],
    },
  ]);
  f.reopen();
  const pending = formalLayerLanguages(f.db, 'units.language.get', {
    manuscriptId: f.a.scope.slice(11),
    unitId,
    layerId,
  });
  expect(pending).toMatchObject([
    {
      ranges: [
        {
          state: 'pending',
          reason: 'replacement',
          evidence: [{ languageId: defaultId, wasExplicit: true }],
        },
      ],
    },
  ]);
  expect(JSON.stringify(pending)).not.toContain('private-evidence');
});
it('rejects wrong owners, archived layers and out-of-scope parameters', () => {
  const f = fixture();
  const manuscriptId = f.a.scope.slice(11),
    layerId = f.a.unit.layerId;
  const scope = { manuscriptId, layerId };
  const reject = (command: string, args: Record<string, string>) =>
    expect(() => formalLayerLanguages(f.db, command, args)).toThrow(InvalidReadScope);
  reject('layers.listLinks', scope);
  reject('layers.listLinks', { manuscriptId: 'absent' });
  reject('layers.listLanguageMembers', { manuscriptId, layerId: f.b.unit.layerId });
  reject('layers.conversionOptions', { manuscriptId, layerId: f.b.unit.layerId });
  reject('units.language.get', { ...scope, unitId: f.b.unit.id });
  reject('units.language.get', { ...scope, unitId: f.a.unit.id, extra: 'private' });
  f.db
    .prepare("UPDATE layers SET deleted_at='2026-01-01',retain_until='2026-01-08' WHERE id=?")
    .run(layerId);
  reject('layers.listLanguageMembers', scope);
  reject('layers.conversionOptions', scope);
  reject('units.language.get', { ...scope, unitId: f.a.unit.id });
});
