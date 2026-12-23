/** @vitest-environment jsdom */
import { featureFlags } from '../ai/config/featureFlags';
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  DesktopTranscriptionSegmentFilter,
  SegmentFilterStatus,
  type SegmentFilterPanelProps,
} from './DesktopTranscriptionSegmentFilter';
import type { SegmentFilterCriteria } from './desktopSegmentFilter';

const criteria: SegmentFilterCriteria = {
  layers: null,
  query: '',
  speakers: null,
  certainty: null,
  notes: null,
};

function props(patch: Partial<SegmentFilterPanelProps> = {}): SegmentFilterPanelProps {
  return {
    locale: 'zh-CN',
    criteria,
    result: {
      active: false,
      groups: [],
      hitCount: 12,
      totalCount: 12,
      titleCount: 12,
      showRatio: false,
      matchedUnitIds: [],
      shownUnitIds: null,
      staleUnitIds: [],
    },
    notesStatus: 'ready',
    layers: [
      { id: 'main', name: { und: '转写' }, contentType: 'transcription', sortOrder: 0 },
      { id: 'zh', name: { und: '汉语' }, contentType: 'translation', sortOrder: 1 },
      { id: 'ipa', name: { und: '国际音标' }, contentType: 'transcription', sortOrder: 2 },
    ],
    links: [{ layerId: 'zh', hostLayerId: 'main', isPreferred: true }],
    mainLayerId: 'main',
    speakers: [{ id: 'ada', name: 'Ada' }],
    onCriteria: vi.fn(),
    onRefresh: vi.fn(),
    onClear: vi.fn(),
    onRetryNotes: vi.fn(),
    ...patch,
  };
}

afterEach(() => cleanup());

it('edits the query, keeps it on Escape, and focuses from ⌘F', () => {
  const onCriteria = vi.fn();
  const onClear = vi.fn();
  render(<DesktopTranscriptionSegmentFilter {...props({ onCriteria, onClear })} />);
  const search = screen.getByRole('searchbox', { name: '搜索句段' });
  fireEvent.change(search, { target: { value: 'ka' } });
  expect(onCriteria).toHaveBeenCalledWith({ ...criteria, query: 'ka' });
  search.focus();
  fireEvent.keyDown(search, { key: 'Escape' });
  expect(search).not.toHaveFocus();
  expect(onClear).not.toHaveBeenCalled();
  fireEvent.keyDown(window, { key: 'f', metaKey: true });
  expect(search).toHaveFocus();
});

it('focuses the search box after ⌘F expands a hidden section, then takes typed text', () => {
  const onCriteria = vi.fn();
  function Harness() {
    const [open, setOpen] = useState(false);
    const [next, setNext] = useState(criteria);
    return (
      <div hidden={!open}>
        <DesktopTranscriptionSegmentFilter
          {...props({
            criteria: next,
            onCriteria: (value) => {
              onCriteria(value);
              setNext(value);
            },
            onExpand: () => setOpen(true),
          })}
        />
      </div>
    );
  }
  render(<Harness />);
  fireEvent.keyDown(window, { key: 'f', metaKey: true });
  const search = screen.getByRole('searchbox', { name: '搜索句段' });
  expect(document.activeElement).toBe(search);
  fireEvent.change(document.activeElement as HTMLInputElement, { target: { value: 'ka' } });
  expect(onCriteria).toHaveBeenCalledWith({ ...criteria, query: 'ka' });
  expect(search).toHaveValue('ka');
});

it('keeps an IME composition local until it ends', () => {
  const onCriteria = vi.fn();
  render(<DesktopTranscriptionSegmentFilter {...props({ onCriteria })} />);
  const search = screen.getByRole('searchbox', { name: '搜索句段' });
  fireEvent.compositionStart(search);
  fireEvent.change(search, { target: { value: 'laoren' } });
  expect(onCriteria).not.toHaveBeenCalled();
  expect(search).toHaveValue('laoren');
  fireEvent.compositionEnd(search, { target: { value: '老人' } });
  expect(onCriteria).toHaveBeenCalledTimes(1);
  expect(onCriteria).toHaveBeenCalledWith({ ...criteria, query: '老人' });
});

it('searches speaker names and shows a count that the caller already deduped', () => {
  render(
    <DesktopTranscriptionSegmentFilter
      {...props({
        speakers: [
          { id: 'ada', name: 'Ａda' },
          { id: 'bo', name: '博' },
        ],
        speakerCounts: new Map<string | null, number>([
          ['ada', 2],
          ['bo', 1],
          [null, 3],
        ]),
      })}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: '筛选' }));
  expect(screen.getByRole('checkbox', { name: 'Ａda2' })).toBeTruthy();
  expect(screen.getByRole('checkbox', { name: '说话人未指定3' })).toBeTruthy();
  fireEvent.change(screen.getByRole('searchbox', { name: '搜索说话人' }), {
    target: { value: 'ada' },
  });
  expect(
    within(screen.getByRole('group', { name: '说话人' })).queryByRole('checkbox', { name: /博/ }),
  ).toBeNull();
  expect(
    within(screen.getByRole('group', { name: '受话人' })).getByRole('checkbox', { name: /博/ }),
  ).toBeTruthy();
  expect(screen.getByRole('checkbox', { name: 'Ａda2' })).toBeTruthy();
});

it('selects a dependent layer and an exclusive independent layer', () => {
  const onCriteria = vi.fn();
  render(<DesktopTranscriptionSegmentFilter {...props({ onCriteria })} />);
  fireEvent.click(screen.getByRole('button', { name: '所有层' }));
  expect(screen.getByText('依附层')).toBeTruthy();
  expect(screen.getByText('独立切分层 · 单独选择')).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox', { name: /转写.*主层/ }));
  expect(onCriteria).toHaveBeenLastCalledWith({ ...criteria, layers: ['main'] });
  fireEvent.click(screen.getByRole('checkbox', { name: '汉语' }));
  expect(onCriteria).toHaveBeenCalledWith({ ...criteria, layers: ['main', 'zh'] });
  fireEvent.click(screen.getByRole('radio', { name: '国际音标' }));
  expect(onCriteria).toHaveBeenLastCalledWith({ ...criteria, layers: ['ipa'] });
});

it('shows a speaker chip, the hit ratio, refresh, and the empty state', () => {
  const onCriteria = vi.fn();
  const onRefresh = vi.fn();
  const onClear = vi.fn();
  const { rerender } = render(
    <DesktopTranscriptionSegmentFilter
      {...props({
        onCriteria,
        onRefresh,
        onClear,
        criteria: { ...criteria, speakers: ['ada'] },
        result: {
          active: true,
          groups: [],
          hitCount: 1,
          totalCount: 12,
          titleCount: 1,
          showRatio: true,
          matchedUnitIds: ['a'],
          shownUnitIds: ['a'],
          staleUnitIds: ['a'],
        },
      })}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: '说话人 Ada' }));
  expect(onCriteria).toHaveBeenCalledWith({ ...criteria, speakers: null });
  const status = render(
    <SegmentFilterStatus
      {...props({
        onRefresh,
        onClear,
        result: { ...props().result!, showRatio: true, hitCount: 1, staleUnitIds: ['a'] },
      })}
    />,
  );
  expect(screen.getByText('/12')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '刷新筛选' }));
  expect(onRefresh).toHaveBeenCalledOnce();
  status.unmount();
  rerender(
    <DesktopTranscriptionSegmentFilter
      {...props({
        onClear,
        criteria: { ...criteria, query: 'missing' },
        result: {
          active: true,
          groups: [],
          hitCount: 0,
          totalCount: 12,
          titleCount: 0,
          showRatio: true,
          matchedUnitIds: [],
          shownUnitIds: ['a'],
          staleUnitIds: ['a'],
        },
      })}
    />,
  );
  expect(screen.queryByText('没有符合条件的句段')).toBeNull();
  rerender(
    <DesktopTranscriptionSegmentFilter
      {...props({
        onClear,
        criteria: { ...criteria, query: 'missing' },
        result: {
          active: true,
          groups: [],
          hitCount: 0,
          totalCount: 12,
          titleCount: 0,
          showRatio: true,
          matchedUnitIds: [],
          shownUnitIds: [],
          staleUnitIds: [],
        },
      })}
    />,
  );
  expect(screen.getByText('没有符合条件的句段')).toBeTruthy();
  fireEvent.click(screen.getAllByRole('button', { name: '清除条件' })[0]!);
  expect(onClear).toHaveBeenCalled();
});

it('keeps a failed note read retryable without treating it as no notes', () => {
  const onRetryNotes = vi.fn();
  render(
    <DesktopTranscriptionSegmentFilter
      {...props({
        onRetryNotes,
        notesStatus: 'error',
        criteria: { ...criteria, notes: ['absent'] },
      })}
    />,
  );
  expect(screen.getByText('备注读取失败')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  expect(onRetryNotes).toHaveBeenCalledOnce();
  expect(screen.queryByText('没有符合条件的句段')).toBeNull();
});

it('clears both note choices with Any and returns focus when the popover closes', () => {
  function Panel() {
    const [value, setValue] = useState<SegmentFilterCriteria>({
      ...criteria,
      notes: ['present', 'absent'],
    });
    return (
      <DesktopTranscriptionSegmentFilter {...props({ criteria: value, onCriteria: setValue })} />
    );
  }
  render(<Panel />);
  const trigger = screen.getByRole('button', { name: '筛选' });
  fireEvent.click(trigger);
  const any = screen.getByRole('button', { name: '不限' });
  expect(any.getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(any);
  expect(any.getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole('button', { name: '有备注' }).getAttribute('aria-pressed')).toBe('false');
  expect(screen.getByRole('button', { name: '无备注' }).getAttribute('aria-pressed')).toBe('false');
  fireEvent.keyDown(any, { key: 'Escape' });
  expect(screen.queryByRole('button', { name: '不限' })).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

it('keeps speaker and recipient chips independent when the feature is enabled', () => {
  const saved = featureFlags.desktopInterlocutorsEnabled;
  try {
    Object.assign(featureFlags, { desktopInterlocutorsEnabled: true });
    function Panel() {
      const [value, setValue] = useState<SegmentFilterCriteria>({ ...criteria, speakers: ['ada'] });
      return (
        <DesktopTranscriptionSegmentFilter
          {...props({
            criteria: value,
            onCriteria: setValue,
            recipientCounts: new Map([['ada', 2]]),
          })}
        />
      );
    }
    render(<Panel />);
    fireEvent.click(screen.getByRole('button', { name: '筛选' }));
    const recipient = screen.getByRole('checkbox', { name: 'Ada2' });
    fireEvent.click(recipient);
    expect(recipient).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: '受话人 Ada' }));
    expect(recipient).not.toBeChecked();
    expect(screen.getByRole('button', { name: '说话人 Ada' })).toBeTruthy();
  } finally {
    Object.assign(featureFlags, { desktopInterlocutorsEnabled: saved });
  }
});

it('searches normalized person codes even when display names match', () => {
  render(
    <DesktopTranscriptionSegmentFilter
      {...props({
        speakers: [
          { id: '1', name: 'Ada', code: 'Ａ17' },
          { id: '2', name: 'Ada', code: 'B18' },
        ],
        speakerCounts: new Map([
          ['1', 2],
          ['2', 3],
        ]),
      })}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: '筛选' }));
  fireEvent.change(screen.getByRole('searchbox', { name: '搜索说话人' }), {
    target: { value: 'a17' },
  });
  expect(screen.getByRole('checkbox', { name: 'Ada2' })).toBeTruthy();
  expect(screen.queryByRole('checkbox', { name: 'Ada3' })).toBeNull();
});
