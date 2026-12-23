/**
 * @vitest-environment jsdom
 */

import { MemoryRouter } from 'react-router-dom';
import {
  act,
  cleanup,
  fireEvent,
  render as mount,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { segmentFilterBindings } from './DesktopTranscriptionSegmentFilter';
import { DesktopTranscriptionContextColumn } from './DesktopTranscriptionContextColumn';

const render = (ui: React.ReactElement) => mount(ui, { wrapper: MemoryRouter });

const props = {
  locale: 'zh-CN' as const,
  manuscripts: [{ id: 'ms-1', title: { zh: '村口对话' } }],
  manuscriptId: 'ms-1',
  layerId: null,
  layers: [],
  links: [],
  layerError: '',
  onRenameLayer: vi.fn(),
  onMoveLayer: vi.fn(),
  onDeleteLayer: vi.fn(),
  onSelectLayer: vi.fn(),
  units: [],
  durationLabel: null,
  selectedUnitId: null,
  onSelectManuscript: vi.fn(),
  onSelectUnit: vi.fn(),
};

describe('DesktopTranscriptionContextColumn', () => {
  afterEach(() => cleanup());

  it('expands a collapsed section from the header row, including its count', () => {
    render(<DesktopTranscriptionContextColumn {...props} />);
    expect(screen.queryByRole('button', { name: /村口对话/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '层0' }));

    expect(screen.getByRole('button', { name: '层0' }).getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '转写稿' }));
    expect(screen.getByRole('button', { name: /村口对话/ })).toBeTruthy();
  });

  it('defers segment previews until expansion and keeps the search field and counts', () => {
    const loadGroups = vi.fn(() => []);
    const view = {
      model: { units: [{ id: 'unrelated' }] },
      criteria: { layers: null, query: 'ŋa', speakers: null, certainty: null, notes: null },
      notesStatus: 'ready' as const,
      result: {
        active: true,
        get groups() {
          return loadGroups();
        },
        hitCount: 1,
        totalCount: 2,
        titleCount: 1,
        showRatio: true,
        matchedUnitIds: ['a'],
        shownUnitIds: ['a'],
        staleUnitIds: [],
      },
    };
    const filter = segmentFilterBindings(view, [], {
      onCriteria: vi.fn(),
      onClear: vi.fn(),
      onRetryNotes: vi.fn(),
      onRefresh: vi.fn(),
    });
    expect(filter).not.toHaveProperty('model');
    render(
      <DesktopTranscriptionContextColumn
        {...props}
        progress={{ total: 2, timed: 1 }}
        segmentFilter={filter}
      />,
    );
    const search = screen.getByRole('searchbox', { hidden: true });
    expect(search).toHaveValue('ŋa');
    expect(loadGroups).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /句段/ }));
    expect(loadGroups).toHaveBeenCalled();
    expect(screen.getByRole('searchbox')).toBe(search);
    expect(screen.getByText('/2')).toBeInTheDocument();
  });

  it('hangs the layer under the host chosen in the dialog', async () => {
    const onSetHosts = vi.fn();
    const layers = [
      {
        id: 'tx-1',
        name: { zh: '国际音标' },
        contentType: 'transcription',
        tierType: 'time-aligned',
        sortOrder: 0,
        contentCount: 0,
      },
      {
        id: 'tx-2',
        name: { zh: '汉字转写' },
        contentType: 'transcription',
        tierType: 'time-aligned',
        sortOrder: 1,
        contentCount: 0,
      },
      {
        id: 'tl-1',
        name: { zh: '英语' },
        contentType: 'translation',
        tierType: 'symbolic-association',
        sortOrder: 0,
        contentCount: 0,
      },
    ];
    const links = [
      {
        layerId: 'tl-1',
        hostLayerId: 'tx-1',
        isPreferred: true,
        sortOrder: 0,
        linkType: 'free' as const,
      },
    ];
    const { rerender, container } = render(
      <DesktopTranscriptionContextColumn
        {...props}
        layers={layers}
        links={links}
        onPreviewHosts={vi.fn().mockResolvedValue({ removed: [], blocked: false })}
        onSetHosts={onSetHosts}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '层3' }));
    const names = () =>
      [...container.querySelectorAll('.desktop-tx-layer-list__line .desktop-tx-context__name')].map(
        (node) => node.textContent,
      );
    expect(names()).toEqual(['国际音标', '英语', '汉字转写']);
    rerender(
      <DesktopTranscriptionContextColumn
        {...props}
        layers={layers}
        links={links}
        onPreviewHosts={vi.fn().mockResolvedValue({ removed: [], blocked: false })}
        onSetHosts={onSetHosts}
        layerRequest={{ nonce: 1, layerId: 'tl-1', action: 'hosts' }}
      />,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: '汉字转写' }));
    fireEvent.click(screen.getByRole('radio', { name: '汉字转写 显示在此层下' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '保存' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(onSetHosts).toHaveBeenCalledWith(
      expect.objectContaining({ preferredHostLayerId: 'tx-2', hostLayerIds: ['tx-1', 'tx-2'] }),
    );
    rerender(
      <DesktopTranscriptionContextColumn
        {...props}
        layers={layers}
        links={[
          {
            layerId: 'tl-1',
            hostLayerId: 'tx-2',
            isPreferred: true,
            sortOrder: 0,
            linkType: 'free' as const,
          },
        ]}
        onPreviewHosts={vi.fn().mockResolvedValue({ removed: [], blocked: false })}
        onSetHosts={onSetHosts}
      />,
    );
    expect(names()).toEqual(['国际音标', '汉字转写', '英语']);
  });

  it('locates an independent-layer row and previews a stale hit', () => {
    vi.useFakeTimers();
    const onSelectUnit = vi.fn();
    render(
      <DesktopTranscriptionContextColumn
        {...props}
        onSelectUnit={onSelectUnit}
        segmentFilter={{
          criteria: { layers: null, query: 'ŋa', speakers: null, certainty: null, notes: null },
          notesStatus: 'ready',
          speakers: [],
          onCriteria: vi.fn(),
          onRefresh: vi.fn(),
          onClear: vi.fn(),
          onRetryNotes: vi.fn(),
          result: {
            active: true,
            groups: [
              {
                rootLayerId: 'ipa',
                name: '国际音标',
                showHeader: true,
                count: 1,
                rows: [
                  {
                    unitId: 'sound',
                    rootLayerId: 'ipa',
                    trackLayerId: 'ipa',
                    sortOrder: 0,
                    startMs: 0,
                    endMs: 1000,
                    speakerId: null,
                    bodyLayerId: 'ipa',
                    body: 'ŋa',
                    bodyRanges: [[0, 2]],
                    summaries: [
                      {
                        layerId: 'zh',
                        layerName: '汉语',
                        text: '老人',
                        ranges: [[0, 2]],
                        excerpt: '老人',
                      },
                    ],
                    preview: [
                      {
                        layerId: 'ipa',
                        layerName: '国际音标',
                        text: 'ŋa',
                        ranges: [[0, 2]],
                        certainty: null,
                      },
                      {
                        layerId: 'zh',
                        layerName: '汉语',
                        text: '老人',
                        ranges: [],
                        certainty: 'certain',
                      },
                    ],
                    noteTexts: [],
                    stale: true,
                  },
                ],
              },
            ],
            hitCount: 1,
            totalCount: 2,
            titleCount: 1,
            showRatio: true,
            matchedUnitIds: ['sound'],
            shownUnitIds: ['sound'],
            staleUnitIds: ['sound'],
          },
        }}
      />,
    );
    expect(screen.queryByRole('button', { name: /说话人/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /句段/ }));
    expect(screen.getByText('汉语 · 老人')).toBeTruthy();
    expect(screen.getByText('已不符合')).toBeTruthy();
    const row = screen.getByRole('button', { name: /ŋa/ });
    fireEvent.mouseEnter(row.parentElement!);
    expect(screen.queryByRole('tooltip')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(400);
    });
    const tooltip = screen.getByRole('tooltip');
    expect(within(tooltip).getByText('说话人').nextElementSibling?.textContent).toBe(
      '说话人未指定',
    );
    expect(within(tooltip).getByText('时间').nextElementSibling?.textContent).toContain(
      '00:00.0–00:01.0',
    );
    const sections = tooltip.querySelectorAll('.desktop-tx-segment__preview-layer');
    expect(sections[0]?.textContent).toContain('国际音标ŋa确信程度未评定');
    expect(sections[1]?.textContent).toContain('汉语老人确信程度确定');
    expect(within(tooltip).getByText('备注').nextElementSibling?.textContent).toBe('无备注');
    expect(tooltip.textContent).not.toContain('未标注');
    const head = screen.getByRole('button', { name: /句段/ }).closest('.desktop-tx-context__head')!;
    expect(within(head as HTMLElement).getByText('/2')).toBeTruthy();
    expect(within(head as HTMLElement).getByRole('button', { name: '清除条件' })).toBeTruthy();
    fireEvent.mouseLeave(row.parentElement!);
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.click(row);
    expect(onSelectUnit).toHaveBeenCalledWith('sound', 'ipa');
    vi.useRealTimers();
  });

  it('keeps snapshotted rows visible when a later note read fails', () => {
    render(
      <DesktopTranscriptionContextColumn
        {...props}
        segmentFilter={{
          criteria: { layers: null, query: '', speakers: null, certainty: null, notes: ['absent'] },
          notesStatus: 'error',
          speakers: [],
          onCriteria: vi.fn(),
          onRefresh: vi.fn(),
          onClear: vi.fn(),
          onRetryNotes: vi.fn(),
          result: {
            active: true,
            groups: [
              {
                rootLayerId: 'main',
                name: '转写',
                showHeader: false,
                count: 1,
                rows: [
                  {
                    unitId: 'plain',
                    rootLayerId: 'main',
                    trackLayerId: 'main',
                    sortOrder: 0,
                    startMs: 0,
                    endMs: 1000,
                    speakerId: null,
                    bodyLayerId: 'main',
                    body: 'plain',
                    bodyRanges: [],
                    summaries: [],
                    preview: [],
                    noteTexts: [],
                    stale: false,
                  },
                ],
              },
            ],
            hitCount: 1,
            totalCount: 2,
            titleCount: 1,
            showRatio: true,
            matchedUnitIds: ['plain'],
            shownUnitIds: ['plain'],
            staleUnitIds: [],
          },
        }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /句段/ }));
    expect(screen.getByRole('button', { name: /plain/ })).toBeTruthy();
    expect(screen.getByText('备注读取失败')).toBeTruthy();
    expect(screen.getByRole('button', { name: '重试' })).toBeTruthy();
  });
});
