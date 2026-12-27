import { expect, it } from 'vitest';
import { formalDetails, type DetailScope } from './formalDetails';
import { InvalidReadScope } from './formalRead';
import { fixture } from './historyCoverage.fixture';
import type { LayerMetadataView } from './layerMetadata';
import type { MetadataSnapshot } from './metadataSnapshot';
import { closeDesktopSession } from './projectSession';
import { withReadOnlyProject } from './readOnlyProject';
import type { UnitRecord } from './unitRecords';

it('matches the public desktop metadata and committed forms after closing and reopening', () => {
  const f = fixture();
  const manuscriptId = f.a.scope.slice('manuscript/'.length);
  const layerId = f.a.unit.layerId;
  const unitId = f.a.unit.id;
  const target = { unitId, textLayerId: layerId, includeForms: true };
  const view = f.call<LayerMetadataView>('layers.metadata.get', { id: layerId });
  f.call('layers.metadata.update', {
    id: layerId,
    operationId: 'layer',
    baseline: view.baseline,
    patch: { participantLabel: 'private-person', dataCategory: 'description', delimiter: '/' },
  });
  const record = f.call<UnitRecord>('units.record.get', target);
  f.call('units.record.update', {
    unitId,
    textLayerId: layerId,
    operationId: 'form',
    baseline: record,
    patch: { ungrammatical: 'suspect', actualForm: 'A', targetForm: 'B' },
    formEdit: {
      type: 'save',
      id: 'range',
      textId: record.forms?.textId,
      revision: record.forms?.revision,
      start: 0,
      end: 1,
      side: 'actual',
      counterpart: 'B',
    },
  });
  f.call('units.putTextDraft', { unitId, textLayerId: layerId, rawInput: 'private-draft' });
  f.reopen();
  const identity = f.call<{ id: string }>('project.get');
  const project = f.call<MetadataSnapshot>('project.metadata.get', { id: identity.id });
  const manuscript = f.call<MetadataSnapshot>('manuscripts.metadata.get', { id: manuscriptId });
  const layer = f.call<LayerMetadataView>('layers.metadata.get', { id: layerId });
  const unit = f.call<UnitRecord>('units.record.get', target);
  expect(layer.metadata.participantLabel).toBe('private-person');
  expect(unit.forms?.ranges[0]?.selected).toBe('A');
  closeDesktopSession(f.sessionId);
  withReadOnlyProject(f.folder, (db) => {
    expect(formalDetails(db, { command: 'project.get' })).toEqual(identity);
    const summary = formalDetails(db, { command: 'project.metadata.get' });
    const detail = formalDetails(db, { command: 'manuscripts.metadata.get', manuscriptId });
    const fields = formalDetails(db, { command: 'layers.metadata.get', manuscriptId, layerId });
    const saved = formalDetails(db, { command: 'units.record.get', manuscriptId, layerId, unitId });
    expect(summary).toMatchObject({
      id: project.id,
      description: project.description,
      title: project.title,
      revision: project.revision,
      objectLanguages: project.objectLanguages,
      workingLanguages: project.workingLanguages,
      languageDisplays: project.languageDisplays,
    });
    expect(detail).toMatchObject({
      id: manuscript.id,
      title: manuscript.title,
      source: manuscript.source,
      relations: manuscript.relations,
      workingLanguages: manuscript.workingLanguages,
    });
    expect(fields).toMatchObject({
      metadata: { id: layerId, dataCategory: 'description', delimiter: '/' },
      members: layer.members,
      hosts: layer.hosts,
    });
    expect(saved).toEqual({
      ...unit,
      manuscriptId,
      unitId,
      unitLayerId: layerId,
      textLayerId: layerId,
    });
    expect(JSON.stringify([summary, detail, fields, saved])).not.toMatch(
      /private-|fieldValues|definitionRevisions|materialReceipt|availableLayers|baseline|participantLabel|provenance/,
    );
  });
});

it('does not reveal a protected source or a linked text from the wrong manuscript', () => {
  const f = fixture();
  const manuscriptId = f.a.scope.slice('manuscript/'.length);
  const { id: layerId } = f.call<{ id: string }>('layers.create', {
    manuscriptId,
    key: 'tr',
    name: { und: 'Translation' },
    tierType: 'symbolic-association',
    contentType: 'translation',
    hosts: [{ hostLayerId: f.a.unit.layerId }],
  });
  const source = f.call<MetadataSnapshot>('manuscripts.metadata.get', { id: manuscriptId }).source;
  expect(source?.assetId).toBeTruthy();
  f.db
    .prepare("INSERT INTO asset_sensitivity(asset_id,category) VALUES(?,'identity')")
    .run(source?.assetId);
  expect(formalDetails(f.db, { command: 'manuscripts.metadata.get', manuscriptId })).toMatchObject({
    source: null,
  });
  const scope = {
    command: 'units.record.get' as const,
    manuscriptId,
    layerId,
    unitId: f.a.unit.id,
  };
  expect(formalDetails(f.db, scope)).toMatchObject({
    unitLayerId: f.a.unit.layerId,
    textLayerId: layerId,
    textId: null,
    forms: null,
  });
  expect(() => formalDetails(f.db, { ...scope, unitId: f.b.unit.id })).toThrow(InvalidReadScope);
  f.db.exec('PRAGMA foreign_keys=OFF; DROP TRIGGER layer_links_validate_update');
  f.db
    .prepare('UPDATE layer_links SET host_layer_id=? WHERE layer_id=?')
    .run(f.b.unit.layerId, layerId);
  expect(() =>
    formalDetails(f.db, { command: 'layers.metadata.get', manuscriptId, layerId }),
  ).toThrow(InvalidReadScope);
});

it('rejects foreign, retired and malformed targets rather than ignoring an invalid selector', () => {
  const f = fixture();
  const manuscriptId = f.a.scope.slice('manuscript/'.length);
  const layerId = f.a.unit.layerId;
  const unitId = f.a.unit.id;
  const record = { command: 'units.record.get', manuscriptId, layerId, unitId };
  const layer = { command: 'layers.metadata.get', manuscriptId, layerId };
  const manuscript = { command: 'manuscripts.metadata.get', manuscriptId };
  const reject = (input: unknown) =>
    expect(() => formalDetails(f.db, input as DetailScope)).toThrow(InvalidReadScope);
  reject({ ...record, unitId: f.b.unit.id });
  reject({ ...record, unitId: unitId + '\0suffix' });
  reject({ ...layer, layerId: f.b.unit.layerId });
  reject({ ...manuscript, manuscriptId: 'missing' });
  reject({ ...manuscript, unitId });
  reject({ command: 'project.metadata.get', manuscriptId });
  reject({ command: 'project.get', grantId: 'fake' });
  reject({ command: 'project.location' });
  f.call('manuscripts.delete', { id: manuscriptId });
  reject(record);
  reject(layer);
  reject(manuscript);
});

it('keeps committed review markers and strips unrecognized nested evidence', () => {
  const f = fixture();
  const manuscriptId = f.a.scope.slice('manuscript/'.length);
  const { id: unitId, layerId } = f.a.unit;
  const range = {
    id: 'old',
    start: 0,
    end: 0,
    side: 'actual',
    selected: 'removed',
    counterpart: null,
    needsReview: true,
  };
  f.db
    .prepare('UPDATE unit_texts SET form_ranges_json=? WHERE unit_id=?')
    .run(JSON.stringify([{ ...range, provenance: 'private-person' }]), unitId);
  const result = formalDetails(f.db, {
    command: 'units.record.get',
    manuscriptId,
    layerId,
    unitId,
  });
  expect(result).toHaveProperty('forms.ranges', [range]);
});

it('blocks local paths in identity and source labels', () => {
  const f = fixture();
  const manuscriptId = f.a.scope.slice('manuscript/'.length);
  f.db.prepare('UPDATE project_assets SET display_name=?').run('C:\\private\\test.wav');
  expect(formalDetails(f.db, { command: 'manuscripts.metadata.get', manuscriptId })).toMatchObject({
    source: null,
  });
  f.db
    .prepare('UPDATE project SET title_json=?')
    .run(JSON.stringify({ und: '/private/user/project' }));
  expect(() => formalDetails(f.db, { command: 'project.get' })).toThrow(InvalidReadScope);
  expect(() => formalDetails(f.db, { command: 'project.metadata.get' })).toThrow(InvalidReadScope);
});
