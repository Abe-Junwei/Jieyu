import { expect, it } from 'vitest';
import {
  contextTargetIds,
  isTextMenuLayer,
  preferredMenuHost,
  mergeMenuFailureKey,
} from './desktopTranscriptionMenuContext';
import { layerCreateParams } from './desktopTranscriptionLayerCommands';
import { segmentMenuTargets } from './desktopTranscriptionSegmentMenu';

it('keeps exact selected targets and rejects an incompatible batch without narrowing it', () => {
  expect(contextTargetIds('a', ['a', 'b'])).toEqual(['a', 'b']);
  expect(contextTargetIds('c', ['a', 'b'])).toEqual(['c']);
  expect(segmentMenuTargets('a', ['a', 'missing'], ['a'])).toEqual([]);
  expect(isTextMenuLayer({ contentType: 'transcription', modality: 'audio' })).toBe(false);
  expect(isTextMenuLayer({ contentType: 'translation', modality: 'text' })).toBe(true);
});

it('uses the clicked layer preferred host and never falls back to a different host', () => {
  const layers = ['a', 'b'].map((id) => ({
    id,
    contentType: 'transcription',
    tierType: 'time-aligned',
  }));
  layers.push({ id: 'tr', contentType: 'translation', tierType: 'symbolic-association' });
  const links = [
    { layerId: 'tr', hostLayerId: 'a', isPreferred: false },
    { layerId: 'tr', hostLayerId: 'b', isPreferred: true },
  ];
  expect(preferredMenuHost(layers, links, 'tr')?.id).toBe('b');
  const input = {
    kind: 'translation' as const,
    label: 'Translation',
    manuscriptId: 'm',
    currentLayerId: 'tr',
    layers,
    links,
    deletedKeys: [],
  };
  expect(layerCreateParams(input).hosts).toEqual([{ hostLayerId: 'b', preferred: true }]);
  expect(
    preferredMenuHost(
      layers,
      links.map((link) => ({ ...link, isPreferred: false })),
      'tr',
    ),
  ).toBeUndefined();
  expect(() => layerCreateParams({ ...input, links: [] })).toThrow(
    'layer host is not a transcription layer',
  );
});

it('explains known merge preview rejections without exposing internal error text', () => {
  expect(mergeMenuFailureKey(new Error('unit has a time draft'))).toBe(
    'app.desktopTranscription.menuMergeTimeDraft',
  );
  expect(mergeMenuFailureKey(new Error('child intervals overlap'))).toBe(
    'app.desktopTranscription.menuMergeChildren',
  );
  expect(mergeMenuFailureKey(new Error('unexpected storage failure'))).toBe(
    'app.desktopTranscription.mergeFailed',
  );
});
