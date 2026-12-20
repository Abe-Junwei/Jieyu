import { expect } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { readEffect } from './historyCoverage.queries';
import type { VerifyCoverageEffect } from './historyCoverage.cases';

const languageId = 'synthetic-fixture-language';
export function layers() {
  const f = fixture(),
    manuscriptId = f.a.scope.slice(11),
    id = f.a.unit.layerId;
  const translation = f.call<{ id: string }>('layers.create', {
    manuscriptId,
    key: 'tl',
    sortOrder: 1,
    name: { und: 'Translation' },
    tierType: 'symbolic-association',
    contentType: 'translation',
    hosts: [{ hostLayerId: id, preferred: true }],
  });
  return { f, manuscriptId, id, layerId: translation.id };
}
export const coverageScenarios = {
  'layers.listLanguageMembers|default|desktop:call': (verify) => {
    const f = fixture(),
      id = f.a.unit.layerId;
    expect(verify(readEffect(f, { id }))).toEqual([{ languageId, orthographyId: null }]);
    expect(f.call('layers.metadata.get', { id })).toMatchObject({ metadata: { languageId } });
  },
  'layers.metadata.get|hosts|desktop:call': (verify) => {
    const { f, id, layerId } = layers();
    expect(verify(readEffect(f, { id: layerId }))).toMatchObject({
      metadata: { id: layerId, languageId },
      hosts: [{ hostLayerId: id, isPreferred: true }],
    });
    expect(f.call('layers.listLanguageMembers', { id: layerId })).toMatchObject([{ languageId }]);
  },
  'layers.metadata.preview|blocked|desktop:call': (verify) => {
    const f = fixture(),
      id = f.a.unit.layerId;
    expect(verify(readEffect(f, { id, patch: { modality: 'audio' } }))).toMatchObject({
      used: 1,
      blocked: true,
    });
    expect(f.call('layers.metadata.get', { id })).toMatchObject({ metadata: { modality: 'text' } });
  },
  'layers.list|order|desktop:call': (verify) => {
    const { f, manuscriptId, id, layerId } = layers();
    expect(verify(readEffect(f, { manuscriptId }))).toMatchObject([{ id }, { id: layerId }]);
    expect(f.call('layers.list', { manuscriptId: f.b.scope.slice(11) })).toMatchObject([
      { id: f.b.unit.layerId },
    ]);
  },
  'layers.listLinks|preferred|desktop:call': (verify) => {
    const { f, manuscriptId, id, layerId } = layers();
    expect(verify(readEffect(f, { manuscriptId }))).toMatchObject([
      { layerId, hostLayerId: id, isPreferred: true },
    ]);
    expect(f.call('layers.listLinks', { manuscriptId: f.b.scope.slice(11) })).toEqual([]);
  },
  'layers.previewHosts|replace|desktop:call': (verify) => {
    const { f, manuscriptId, id, layerId } = layers();
    const other = f.call<{ id: string }>('layers.create', {
      manuscriptId,
      key: 'other',
      name: { und: 'Other' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    });
    expect(
      verify(
        readEffect(f, {
          layerId,
          hostLayerIds: [other.id],
          preferredHostLayerId: other.id,
          linkType: 'free',
        }),
      ),
    ).toMatchObject({ blocked: false, removed: [{ hostLayerId: id, texts: 0, drafts: 0 }] });
    expect(f.call('layers.listLinks', { manuscriptId })).toMatchObject([{ hostLayerId: id }]);
  },
  'layers.listDeleted|soft|desktop:call': (verify) => {
    const { f, manuscriptId, id, layerId } = layers();
    f.call('layers.delete', { id: layerId, mode: 'soft', operationId: 'delete' });
    expect(verify(readEffect(f))).toMatchObject([{ id: layerId }]);
    expect(f.call('layers.list', { manuscriptId })).toMatchObject([{ id }]);
  },
  'layers.listLaneLocks|speaker|desktop:call': (verify) => {
    const f = fixture(),
      layerId = f.a.unit.layerId;
    const speakerId = f.call<{ id: string }>('speakers.create', {
      operationId: globalThis.crypto.randomUUID(),
      name: 'Ada',
    }).id;
    const locks = [{ speakerId, laneIndex: 0 }];
    f.call('layers.replaceLaneLocks', { layerId, locks });
    expect(verify(readEffect(f, { manuscriptId: f.a.scope.slice(11) }))).toEqual([
      { layerId, ...locks[0] },
    ]);
    expect(f.call('layers.listLaneLocks', { manuscriptId: f.b.scope.slice(11) })).toEqual([]);
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
