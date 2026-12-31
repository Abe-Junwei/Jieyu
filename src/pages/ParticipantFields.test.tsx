// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import {
  rememberOpenProjectSession,
  forgetOpenProjectSession,
} from '../desktop/openProjectSession';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { ParticipantDetail } from '../app/desktopProjectReadPageAccess';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { ParticipantFields, participantAge, validateParticipantFields } from './ParticipantFields';
import { participantProofClip } from './participantProofClip';
import { normalizeParticipantFields, newLanguage } from './ParticipantFieldsModel';

vi.mock('./participantProofClip', () => ({ participantProofClip: vi.fn() }));

beforeAll(async () => {
  await preloadLocaleDictionary('zh-CN');
  await preloadLocaleDictionary('en-US');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.mocked(participantProofClip).mockReset();
  forgetOpenProjectSession();
});
function fixture(): ParticipantDetail {
  return {
    id: null,
    basis: 'fresh',
    restricted: false,
    roles: [],
    assets: [{ id: 'proof', label: 'clip', sha256: 'sha', durationMs: 2200 }],
    languages: [{ id: 'l', label: 'lang' }],
    materials: [],
    durationMs: 0,
    referenced: false,
    definitions: [],
    data: {
      fields: {},
      languages: [],
      evidence: [],
      newRoles: [],
      projectRoles: [],
      fieldValues: {},
    },
  };
}
function mount(
  detail: ParticipantDetail,
  section: 'main' | 'extra' = 'main',
  error: string | null = null,
  desktopCall: DesktopReadHost['desktopCall'] = vi.fn(),
  locale: 'zh-CN' | 'en-US' = 'zh-CN',
) {
  const change = vi.fn();
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: async () => ({ url: '' }),
    desktopCall,
  };
  function View() {
    const [data, setData] = useState(detail.data);
    return (
      <LocaleProvider locale={locale}>
        <ParticipantFields
          host={host}
          sessionId="session"
          detail={detail}
          data={data}
          section={section}
          error={error}
          onChange={(next) => {
            change(next);
            setData(next);
          }}
        />
      </LocaleProvider>
    );
  }
  render(<View />);
  return change;
}
function fill(name: string, value: string) {
  fireEvent.change(screen.getByLabelText(name), { target: { value } });
}
it('distinguishes birth years from complete dates and rejects nonexistent birthdays', () => {
  const now = new Date(2025, 0, 1);
  expect(participantAge('zh-CN', { birthDate: '2001' }, now)).toBe('约 24 岁');
  expect(participantAge('zh-CN', { birthDate: '2001-01-02' }, now)).toBe('23 岁');
  expect(participantAge('zh-CN', { birthDate: '2001-01-01' }, now)).toBe('24 岁');
  expect(participantAge('zh-CN', { birthDate: '2001-02-29' }, now)).toBe('');
  const change = mount(fixture());
  fill('出生日期', '2001');
  expect(change).toHaveBeenLastCalledWith(
    expect.objectContaining({ fields: { birthDate: '2001' } }),
  );
  fill('出生日期', '2001-01-01');
  expect(change).toHaveBeenLastCalledWith(
    expect.objectContaining({ fields: { birthDate: '2001-01-01' } }),
  );
});
it.each([
  { pseudonym: 'alias' },
  { consentStatus: 'withdrawn' as const },
  { consentStatus: 'refused' as const },
])('keeps private names out of the DOM before explicit reveal %o', (fields) => {
  const detail = fixture();
  detail.id = 'id';
  detail.data.fields = { code: 'P1', name: 'hidden', ...fields };
  const change = mount(detail);
  expect(document.body.innerHTML).not.toContain('value="hidden"');
  fireEvent.click(screen.getByText('查看真实姓名'));
  expect(screen.getByDisplayValue('hidden')).toBeTruthy();
  fireEvent.click(screen.getByText('隐藏真实姓名'));
  expect(screen.queryByDisplayValue('hidden')).toBeNull();
  expect(change).not.toHaveBeenCalled();
});
it('opens and focuses the first invalid field, including nested languages', () => {
  const detail = fixture();
  const language = newLanguage();
  detail.data.languages = [language];
  const error = validateParticipantFields(detail.data, detail);
  expect(error).toBe('language-' + language.id);
  mount(detail, 'main', error);
  const select = screen.getByLabelText('语言');
  expect(document.activeElement).toBe(select);
  expect(document.getElementById(select.getAttribute('aria-describedby')!)?.textContent).toMatch(
    /^请选择/,
  );
  expect(select.closest('.participant-field-action')?.querySelector('button')?.textContent).toBe(
    '移除',
  );
  const add = screen.getByText('添加语言');
  expect(select.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(document.activeElement?.closest('details:not([open])')).toBeNull();
});
it('allows code-only profiles, keeps custom education and external languages meaningful and preserves translated notes', () => {
  const detail = fixture();
  const data = detail.data;
  expect(validateParticipantFields(data, detail)).toBeNull();
  data.fields = { education: 'other' };
  expect(validateParticipantFields(data, detail)).toBe('educationOther');
  data.fields = {
    education: 'other',
    educationOther: 'x',
    phone: ' ',
    notes: { und: ' ', en: 'keep' },
  };
  data.languages = [{ ...newLanguage(), externalLabel: ' x ', contexts: ' ' }];
  expect(validateParticipantFields(data, detail)).toBeNull();
  expect(normalizeParticipantFields(data)).toMatchObject({
    fields: { phone: null, notes: { en: 'keep' } },
    languages: [{ externalLabel: ' x ', contexts: null }],
  });
  expect(data.fields.notes).toEqual({ und: ' ', en: 'keep' });
});
it('stages evidence until application and prevents duplicate or out-of-bounds links', () => {
  const change = mount(fixture(), 'extra');
  const action = screen.getByText('关联证明').closest('button')!;
  expect(action.classList.contains('panel-button--subtle')).toBe(true);
  expect(action.querySelector('svg')).toBeTruthy();
  fireEvent.click(action);
  fill('原件', 'proof');
  fireEvent.click(screen.getByText('应用到草稿'));
  expect(change).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText(/确认将此原件/));
  fill('开始时间', '00:00:00.500');
  fill('结束时间', '00:00:02.201');
  fireEvent.click(screen.getByText('应用到草稿'));
  expect(change).not.toHaveBeenCalled();
  fill('结束时间', '00:00:02.200');
  fireEvent.click(screen.getByText('应用到草稿'));
  expect(change).toHaveBeenLastCalledWith(
    expect.objectContaining({
      evidence: [{ assetId: 'proof', sha256: 'sha', startMs: 500, endMs: 2200 }],
    }),
  );
  fireEvent.click(action);
  expect(screen.getByText('所有可用原件均已关联。')).toBeTruthy();
  expect(screen.queryByLabelText('原件')).toBeNull();
  expect(screen.getByRole('tab', { name: '从本地添加' })).toBeEnabled();
  fireEvent.click(screen.getByText('取消'));
  fireEvent.click(screen.getByText('查看'));
  fireEvent.click(screen.getByText('编辑关联'));
  fireEvent.click(screen.getByText('取消'));
  expect(change).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText('解除关联'));
  expect(change).toHaveBeenLastCalledWith(expect.objectContaining({ evidence: [] }));
});
it('retains the display form of codes and untouched values when editing a contact', () => {
  const detail = fixture();
  detail.id = 'person-1';
  const original = {
    code: '　Ｓ０１　',
    name: ' A ',
    origin: ' R ',
    phone: '123',
    notes: { und: ' note ' },
  };
  const language = { ...newLanguage(), externalLabel: ' Z ', contexts: ' C ' };
  detail.data.fields = original;
  detail.data.languages = [language];
  const change = mount(detail);
  fill('联系电话', '456');
  const draft = change.mock.lastCall?.[0];
  expect(normalizeParticipantFields(draft)).toEqual({
    ...detail.data,
    fields: { ...original, phone: '456' },
  });
});
it('omits the language count until a language has been added', () => {
  mount(fixture());
  expect(screen.queryByText(/0 种语言/)).toBeNull();
});
it('pins the active notes translation during clearing and preserves other translations', () => {
  const detail = fixture();
  detail.data.fields.notes = { en: 'English', zh: '中文', und: 'Other' };
  const change = mount(detail, 'extra');
  expect(screen.getByDisplayValue('中文')).toBeTruthy();
  fill('备注', '');
  expect(screen.queryByDisplayValue('Other')).toBeNull();
  fill('备注', '更新');
  expect(change).toHaveBeenLastCalledWith(
    expect.objectContaining({ fields: { notes: { en: 'English', zh: '更新', und: 'Other' } } }),
  );
});
it('stores external languages locally with childhood or a specified age and proficiency details', () => {
  const detail = fixture();
  const change = mount(detail);
  const action = screen.getByText('添加语言').closest('button')!;
  expect(action.classList.contains('panel-button--subtle')).toBe(true);
  expect(action.querySelector('svg')).toBeTruthy();
  fireEvent.click(action);
  fill('语言', 'external');
  fill('项目外语言', 'Local');
  fill('语言身份', 'native');
  fill('习得年龄', 'specificAge');
  fill('指定年龄', '3');
  fill('听', 'fluent');
  expect(change.mock.lastCall?.[0].languages).toMatchObject([
    {
      languageId: null,
      externalLabel: 'Local',
      relationship: 'native',
      acquiredAge: 3,
      fromChildhood: false,
      listening: 'fluent',
    },
  ]);
  fill('习得年龄', 'childhood');
  expect(change.mock.lastCall?.[0].languages).toMatchObject([
    { acquiredAge: null, fromChildhood: true },
  ]);
});
it('asks to review the last saved link, preserves consent and requires a fresh confirmation when switching originals', () => {
  const detail = fixture();
  detail.id = 'speaker';
  detail.data.fields.consentStatus = 'granted';
  detail.assets.push({ id: 'second', label: 'document', sha256: 'sha2', durationMs: null });
  detail.data.evidence = [{ assetId: 'proof', sha256: 'sha', startMs: null, endMs: null }];
  const change = mount(detail, 'extra');
  fireEvent.click(screen.getByText('解除关联'));
  expect(change).toHaveBeenLastCalledWith(
    expect.objectContaining({ evidence: [], fields: { consentStatus: 'granted' } }),
  );
  expect(screen.getByRole('status').textContent).toMatch(
    /最后一份证明.*复核.*仍保留.*敏感类别.*不会自动改变/,
  );
  fireEvent.click(screen.getByText('关联证明'));
  fill('原件', 'proof');
  fireEvent.click(screen.getByLabelText(/确认将此原件/));
  fill('原件', 'second');
  fireEvent.click(screen.getByText('应用到草稿'));
  expect(change).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByLabelText(/确认将此原件/));
  fireEvent.click(screen.getByText('应用到草稿'));
  expect(change).toHaveBeenLastCalledWith(
    expect.objectContaining({
      evidence: [{ assetId: 'second', sha256: 'sha2', startMs: null, endMs: null }],
    }),
  );
  expect(screen.getByRole('status').textContent).toMatch(/解除关联后.*仍保留/);
});
function openPreview(preview: () => Promise<unknown>, sha256 = 'sha', whole = false) {
  rememberOpenProjectSession('session');
  const detail = fixture();
  detail.data.evidence = [
    { assetId: 'proof', sha256, startMs: whole ? null : 500, endMs: whole ? null : 1700 },
  ];
  const desktopCall = vi.fn(async (_session, method, _input) =>
    method === 'assets.preview' ? preview() : { released: true },
  );
  const change = mount(detail, 'extra', null, desktopCall);
  const trigger = screen.getByText('查看').closest('button')!;
  trigger.focus();
  fireEvent.click(trigger);
  return { desktopCall, change, trigger };
}
const readyPreview = {
  status: 'ready',
  assetId: 'proof',
  url: 'jieyu-media://local/sample',
  byteSize: 60000,
  previewId: 'grant',
};

it.each(['audio', 'video'])(
  'views selected %s range locally, returns to the draft and revokes the grant',
  async (previewKind) => {
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:clipped', revokeObjectURL });
    vi.mocked(participantProofClip).mockResolvedValue(new Blob());
    const { desktopCall, change, trigger } = openPreview(async () => ({
      ...readyPreview,
      previewKind,
    }));
    const media = await screen.findByLabelText<HTMLMediaElement>('clip');
    expect(desktopCall).toHaveBeenCalledWith('session', 'assets.preview', { assetId: 'proof' });
    expect(media.tagName.toLowerCase()).toBe(previewKind);
    expect(media.src).toBe('blob:clipped');
    expect(participantProofClip).toHaveBeenCalledWith(
      { previewKind, url: readyPreview.url, byteSize: 60000 },
      500,
      1700,
      expect.any(AbortSignal),
    );
    expect(media.currentTime).toBe(0);
    fireEvent.keyDown(media, { key: 'Escape' });
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    expect(desktopCall).toHaveBeenCalledWith('session', 'assets.releasePreview', {
      previewId: 'grant',
    });
    expect(change).not.toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:clipped');
  },
);

it('never mounts the original player if clipping fails', async () => {
  vi.mocked(participantProofClip).mockRejectedValue(new Error('unsupported'));
  const { desktopCall } = openPreview(async () => ({ ...readyPreview, previewKind: 'video' }));
  expect((await screen.findByRole('alert')).textContent).toMatch(/解码.*64 MiB/);
  expect(document.querySelector('video,audio')).toBeNull();
  expect(desktopCall).toHaveBeenCalledWith('session', 'assets.releasePreview', {
    previewId: 'grant',
  });
});

it('cancels clipping on close and ignores a late completion', async () => {
  const createObjectURL = vi.fn();
  vi.stubGlobal('URL', { createObjectURL });
  let finish!: (clip: Blob) => void;
  vi.mocked(participantProofClip).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  openPreview(async () => ({ ...readyPreview, previewKind: 'audio' }));
  await waitFor(() => expect(participantProofClip).toHaveBeenCalled());
  expect(document.querySelector('audio')).toBeNull();
  fireEvent.click(screen.getByText('关闭'));
  expect(vi.mocked(participantProofClip).mock.calls[0]![3].aborted).toBe(true);
  await act(async () => finish(new Blob()));
  expect(createObjectURL).not.toHaveBeenCalled();
});

it('keeps direct playback for a whole original', async () => {
  openPreview(async () => ({ ...readyPreview, previewKind: 'audio' }), 'sha', true);
  expect((await screen.findByLabelText<HTMLMediaElement>('clip')).src).toBe(readyPreview.url);
  expect(participantProofClip).not.toHaveBeenCalled();
});
it('refuses a changed original before requesting a preview, even for the same asset ID', () => {
  const { desktopCall, change } = openPreview(async () => readyPreview, 'stale');
  expect(screen.getByRole('alert').textContent).toMatch(/校验失败/);
  expect(screen.queryByText('编辑关联')).toBeNull();
  fireEvent.click(screen.getByText('关闭'));
  expect(desktopCall).not.toHaveBeenCalled();
  expect(change).not.toHaveBeenCalled();
});
it.each([
  ['missing', /文件缺失/],
  ['corrupt', /校验失败/],
  ['ready', /不支持预览/],
] as const)(
  'explains an unavailable original (%s) without opening the picker',
  async (status, message) => {
    const { trigger, change } = openPreview(async () => ({
      status,
      assetId: 'proof',
      url: null,
      previewId: null,
      previewKind: null,
    }));
    expect((await screen.findByText(message)).textContent).toBeTruthy();
    expect(screen.queryByText('应用到草稿')).toBeNull();
    fireEvent.click(screen.getByText('关闭'));
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    expect(change).not.toHaveBeenCalled();
  },
);
it('releases an undecodable original immediately and obtains a new grant after retry', async () => {
  const read = vi
    .fn()
    .mockRejectedValueOnce(new Error('read failed'))
    .mockResolvedValueOnce({ ...readyPreview, previewKind: 'image' })
    .mockResolvedValueOnce({
      ...readyPreview,
      previewKind: 'image',
      previewId: 'next',
      url: 'jieyu-media://local/next',
    });
  const { desktopCall, change } = openPreview(read);
  fireEvent.click(await screen.findByText('重试'));
  fireEvent.error(await screen.findByAltText('clip'));
  expect(screen.getByRole('alert').textContent).toMatch(/解码/);
  expect(screen.queryByAltText('clip')).toBeNull();
  expect(desktopCall).toHaveBeenCalledWith('session', 'assets.releasePreview', {
    previewId: 'grant',
  });
  fireEvent.click(screen.getByText('重试'));
  expect((await screen.findByAltText('clip')).getAttribute('src')).toBe('jieyu-media://local/next');
  fireEvent.click(screen.getByText('关闭'));
  expect(desktopCall).toHaveBeenCalledWith('session', 'assets.releasePreview', {
    previewId: 'next',
  });
  expect(change).not.toHaveBeenCalled();
});
it('revokes a late preview after returning to the participant', async () => {
  let finish!: (value: unknown) => void;
  const { desktopCall } = openPreview(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  fireEvent.click(screen.getByText('关闭'));
  await act(async () => finish({ ...readyPreview, previewKind: 'video' }));
  expect(desktopCall).toHaveBeenCalledWith('session', 'assets.releasePreview', {
    previewId: 'grant',
  });
  expect(screen.queryByLabelText('clip')).toBeNull();
});
it.each(['zh-CN', 'en-US'] as const)(
  'distinguishes no proficiency from unknown, inapplicable, education and unset in %s',
  (locale) => {
    const detail = fixture();
    detail.data.fields.education = 'none';
    detail.data.languages = [{ ...newLanguage(), languageId: 'l' }];
    const change = mount(detail, 'main', null, vi.fn(), locale);
    const zh = locale === 'zh-CN';
    const controls = zh
      ? ['综合熟练程度', '听', '说', '读', '写']
      : ['Overall proficiency', 'Listening', 'Speaking', 'Reading', 'Writing'];
    for (const control of controls) {
      const select = screen.getByLabelText<HTMLSelectElement>(control);
      const options = Array.from(select.options).map((o) => o.value);
      expect(options).toEqual(
        expect.arrayContaining(['', 'unknown', 'inapplicable', 'noProficiency']),
      );
      expect(options).not.toContain('none');
      fill(control, 'noProficiency');
      expect(select.selectedOptions[0]?.textContent).toBe(zh ? '不具备' : 'No proficiency');
    }
    expect(change.mock.lastCall?.[0]).toMatchObject({
      fields: { education: 'none' },
      languages: [
        {
          proficiency: 'noProficiency',
          listening: 'noProficiency',
          speaking: 'noProficiency',
          reading: 'noProficiency',
          writing: 'noProficiency',
        },
      ],
    });
  },
);

it('accepts optional decimal years but rejects invalid counts without rounding', () => {
  const detail = fixture();
  detail.data.languages = [{ ...newLanguage(), externalLabel: 'Local', acquiredAge: 0 }];
  const change = mount(detail);
  for (const text of ['0', '0.5', '1.5', '12.5', '16', '']) {
    for (const label of ['受教育年限', '现居地居住年限', '指定年龄']) {
      const input = screen.getByLabelText(label) as HTMLInputElement;
      fill(label, text);
      expect(input.validity.valid).toBe(true);
      expect(input.value).toBe(text);
    }
    const value = text === '' ? null : Number(text);
    const draft = change.mock.lastCall?.[0];
    expect(draft).toMatchObject({
      fields: { schoolYears: value, residenceYears: value },
      languages: [{ acquiredAge: value }],
    });
    expect(validateParticipantFields(draft, detail)).toBeNull();
  }
  for (const value of [-0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    for (const key of ['schoolYears', 'residenceYears'])
      expect(validateParticipantFields({ ...detail.data, fields: { [key]: value } }, detail)).toBe(
        key,
      );
    const row = detail.data.languages[0]!;
    expect(
      validateParticipantFields(
        { ...detail.data, languages: [{ ...row, acquiredAge: value }] },
        detail,
      ),
    ).toBe('acquisition-' + row.id);
  }
});

it('distinguishes an incomplete numeric input from clearing the field', () => {
  const detail = fixture();
  const change = mount(detail);
  const input = screen.getByLabelText('受教育年限') as HTMLInputElement;
  // Chromium returns an empty string for both states. Only badInput distinguishes them.
  Object.defineProperty(input.validity, 'badInput', { value: true, configurable: true });
  fireEvent.input(input);
  expect(validateParticipantFields(change.mock.lastCall?.[0], detail)).toBe('schoolYears');
  Object.defineProperty(input.validity, 'badInput', { value: false, configurable: true });
  fireEvent.input(input);
  expect(change.mock.lastCall?.[0].fields.schoolYears).toBeNull();
});

it('uses month precision for approximate ages and never invents a day', () => {
  const now = new Date(2025, 5, 10);
  expect(participantAge('zh-CN', { birthDate: '2001-06' }, now)).toBe('约 24 岁');
  expect(participantAge('en-US', { birthDate: '2001-07' }, now)).toBe('About 23');
  expect(participantAge('zh-CN', { birthDate: '2025-06' }, now)).toBe('约 0 岁');
  for (const birthDate of ['2025-07', '2025-06-11', '2026', '0000', '2000-13'])
    expect(participantAge('zh-CN', { birthDate }, now)).toBe('');
});

it.each([
  ['1987', '2026'],
  ['1987/6', '2026年6月'],
  ['1987-6-5', '2026.6.15'],
])('accepts both date fields before blur %s', (birthDate, consentDate) => {
  const detail = fixture();
  detail.data.fields = { birthDate, consentDate };
  expect(validateParticipantFields(detail.data, detail)).toBeNull();
  const fields = normalizeParticipantFields(detail.data).fields;
  expect(fields.birthDate).toBe(
    ['1987', '1987-06', '1987-06-05'][birthDate.split(/[-/]/).length - 1],
  );
  expect(fields.consentDate).toBe(
    ['2026', '2026-06', '2026-06-15'][birthDate.split(/[-/]/).length - 1],
  );
});

it.each([
  ['main', '出生日期', '1987-abc', '请填写四位年份'],
  ['main', '出生日期', '1987-13', '月份应在'],
  ['main', '出生日期', '1987-02-29', '日期不存在'],
  ['main', '出生日期', '9999-06', '不能晚于今天'],
  ['extra', '确认日期', '1987-abc', '请填写四位年份'],
  ['extra', '确认日期', '2025-02-29', '日期不存在'],
] as const)('validates %s %s on blur without saving %s', (section, label, raw, message) => {
  mount(fixture(), section);
  const input = screen.getByLabelText(label) as HTMLInputElement;
  fill(label, raw);
  const immediate = !raw.includes('abc') && !raw.startsWith('9999');
  expect(input.getAttribute('aria-invalid')).toBe(String(immediate));
  fireEvent.blur(input);
  expect(input.value).toBe(raw);
  expect(input.getAttribute('aria-invalid')).toBe('true');
  const id = input.getAttribute('aria-describedby')!;
  expect(document.getElementById(id)?.textContent).toContain(message);
  fill(label, '198');
  expect(input.hasAttribute('aria-describedby')).toBe(false);
  fill(label, '1987/6');
  fireEvent.blur(input);
  expect(input.value).toBe('1987-06');
  expect(input.getAttribute('aria-invalid')).toBe('false');
  fill(label, '');
  fireEvent.blur(input);
  expect(input.getAttribute('aria-invalid')).toBe('false');
});

it('checks the normalized future month on blur and permits an unchanged saved date', () => {
  const detail = fixture();
  detail.data.fields.birthDate = '9999-05';
  mount(detail);
  const input = screen.getByLabelText('出生日期') as HTMLInputElement;
  fireEvent.blur(input);
  expect(input.getAttribute('aria-invalid')).toBe('false');
  fill('出生日期', '9999/6');
  fireEvent.blur(input);
  expect(input.value).toBe('9999-06');
  expect(input.getAttribute('aria-invalid')).toBe('true');
  expect(screen.getByText(/不能晚于今天/)).toBeTruthy();
});

it.each([
  ['main', '出生日期'],
  ['extra', '确认日期'],
] as const)('shares live and Enter validation for %s %s', (section, label) => {
  mount(fixture(), section);
  const input = screen.getByLabelText(label);
  for (const value of ['198', '1987-', '1987-0', '1987-02-', '1987-02-0']) {
    fill(label, value);
    expect(input.getAttribute('aria-invalid')).toBe('false');
  }
  for (const [raw, message] of [
    ['1987-13', '月份应在'],
    ['1987/02/29', '日期不存在'],
    ['1987年2月29日', '日期不存在'],
    ['1987-00', '月份应在'],
    ['1987-02-00', '日期不存在'],
  ] as const) {
    fill(label, raw);
    expect(screen.getByRole('alert').textContent).toContain(message);
  }
  fill(label, '1987-0');
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(input.getAttribute('aria-invalid')).toBe('true');
  fill(label, '1988-02-29');
  expect(input.getAttribute('aria-invalid')).toBe('false');
});
