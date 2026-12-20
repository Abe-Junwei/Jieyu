import { expect, it } from 'vitest';
import { fieldLabel, profileDisplayValue } from './LanguageProfileField';

it('translates catalog names without changing the stored vocabulary or custom values', () => {
  expect(fieldLabel('zh-CN', 'speaker_count_l1')).toBe('第一语言人口');
  expect(fieldLabel('zh-CN', 'canonical_tag')).toBe('规范标签');
  expect(profileDisplayValue('en-US', 'scope', 'private-use')).toBe('Private use');
  expect(profileDisplayValue('zh-CN', 'macroarea', 'North America')).toBe('北美洲');
  expect(profileDisplayValue('zh-CN', 'macroarea', 'Africa')).toBe('非洲');
  expect(profileDisplayValue('zh-CN', 'autonym', 'North America')).toBe('North America');
});
