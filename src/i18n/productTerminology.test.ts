// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import { preloadLocaleDictionary, t, tf } from './index';
import { getLayerActionLabels } from './layerActionLabels';

describe('confirmed product terminology', () => {
  beforeAll(async () => {
    await preloadLocaleDictionary('zh-CN');
    await preloadLocaleDictionary('en-US');
  });

  it.each([
    ['zh-CN', '创建转写稿', '转写稿', '未关联录音', '说话人未指定', '对读视图'],
    [
      'en-US',
      'Create transcript',
      'Transcript',
      'No recording attached',
      'No speaker assigned',
      'Parallel view',
    ],
  ] as const)(
    'names the same transcript independently of its recording state (%s)',
    (locale, create, attached, detached, unassigned, parallel) => {
      expect(t(locale, 'app.manuscript.create')).toBe(create);
      expect(t(locale, 'app.workspace.recordingType')).toBe(attached);
      expect(t(locale, 'app.workspace.textType')).toBe(attached);
      expect(t(locale, 'app.workspace.unknownType')).toBe(attached);
      expect(t(locale, 'app.assets.target.manuscript')).toBe(attached);
      expect(t(locale, 'app.workspace.noRecording')).toBe(detached);
      expect(t(locale, 'app.workspace.unknown')).not.toBe(detached);
      expect(t(locale, 'app.workspace.missingRecording')).not.toBe(detached);
      expect(t(locale, 'app.desktopTranscription.segmentSpeakerUnassigned')).toBe(unassigned);
      expect(t(locale, 'transcription.subnav.paired')).toBe(parallel);
    },
  );

  it('keeps four distinct translation choices and separates linked layers from display location', () => {
    const labels = ['Direct', 'Free', 'Literal', 'Pedagogical'] as const;
    expect(labels.map((kind) => t('en-US', `app.desktopTranscription.layerHosts${kind}`))).toEqual([
      'Direct translation',
      'Free translation',
      'Word-for-word translation',
      'Pedagogical translation',
    ]);
    expect(t('en-US', 'app.desktopTranscription.layerHostsHost')).toBe(
      'Linked transcription layers',
    );
    expect(t('en-US', 'app.desktopTranscription.layerHostsPreferred')).toBe('Display under');
    expect(tf('zh-CN', 'app.desktopTranscription.timeFrom', { name: 'IPA' })).toBe('共用句段：IPA');
    expect(tf('en-US', 'app.desktopTranscription.timeFrom', { name: 'IPA' })).toBe(
      'Segments from IPA',
    );
  });

  it('changes Chinese gloss labels without changing English gloss or language-role names', () => {
    expect(t('zh-CN', 'workspace.annotation.glossLabel')).toBe('标注');
    expect(t('en-US', 'workspace.annotation.glossLabel')).toBe('Gloss');
    expect(t('zh-CN', 'workspace.annotation.morphemeGlossLabel')).toBe('词素标注');
    expect(t('en-US', 'workspace.annotation.morphemeGlossLabel')).toBe('Morpheme gloss');
    expect(t('en-US', 'app.creation.object')).toBe('Object languages (at least one)');
    expect(t('en-US', 'app.creation.working')).toBe('Working languages (at least one)');
    expect(getLayerActionLabels('en-US').createTranscriptionLayer).toBe(
      'Create transcription layer',
    );
  });
});
