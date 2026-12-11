/**
 * @vitest-environment jsdom
 */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DesktopTranscriptionEdgeChrome } from './DesktopTranscriptionEdgeChrome';
import { buildLayerTree, emptyFold } from './desktopTranscriptionLayerTree';
import { DesktopTranscriptionLayerRows } from './DesktopTranscriptionLayerRows';
import { layoutSpeakerLane, speakerPaint, type SpeakerLaneChrome } from './desktopSpeakerLanes';

afterEach(() => cleanup());

describe('speaker lane paint', () => {
  it('keeps speaker identity on the host but does not paint its name onto a translation', () => {
    const layout = layoutSpeakerLane(
      [{ id: 'u', startTime: 0, endTime: 1, speakerId: 'ada' }],
      'single',
      {},
    );
    const chrome: SpeakerLaneChrome = {
      layoutOf: () => layout,
      nameOf: () => '阿达',
      isSpeakerLayer: (id) => id !== 'translation',
      modeOf: () => 'single',
      menu: { recent: [], rest: [] },
      setMode: vi.fn(),
      cycle: vi.fn(),
      lock: vi.fn(),
      clearConflicts: vi.fn(),
      assign: vi.fn(),
      clear: vi.fn(),
    };
    expect(speakerPaint(chrome, 'translation', 'u')).not.toHaveProperty('speakerName');
    expect(speakerPaint(chrome, 'transcription', 'u')).toHaveProperty('speakerName', '阿达');
    chrome.layoutOf = () => ({ ...layout, rowCount: 2 });
    expect(speakerPaint(chrome, 'transcription', 'u')).toHaveProperty('frameStyle');
    const text = speakerPaint(chrome, 'transcription', 'u', true, 'ada', 'text');
    expect(text).toHaveProperty('speakerName', '阿达');
    expect(text).not.toHaveProperty('frameStyle');
    expect(text).not.toHaveProperty('overlapCycleIndicator');
  });

  it('paints an untimed paragraph speaker without a time-lane card', () => {
    const chrome: SpeakerLaneChrome = {
      modeOf: () => 'single',
      menu: { recent: [], rest: [] },
      setMode: vi.fn(),
      cycle: vi.fn(),
      lock: vi.fn(),
      clearConflicts: vi.fn(),
      assign: vi.fn(),
      clear: vi.fn(),
      layoutOf: () => layoutSpeakerLane([], 'single', {}),
      nameOf: (id: string | null) => (id === 'speaker' ? '掌声' : ''),
      isSpeakerLayer: (id: string) => id !== 'translation',
    };
    expect(speakerPaint(chrome, 'tx', 'untimed', true, 'speaker')).toMatchObject({
      speakerName: '掌声',
    });
    expect(speakerPaint(chrome, 'translation', 'untimed', true, 'speaker')).not.toHaveProperty(
      'speakerName',
    );
    expect(speakerPaint(chrome, 'tx', 'untimed', false, 'speaker')).not.toHaveProperty(
      'speakerName',
    );
  });

  it('shows the speaker name and the overlap count on a single row', () => {
    const layout = layoutSpeakerLane(
      [
        { id: 'u', startTime: 0, endTime: 2, speakerId: 'ada' },
        { id: 'v', startTime: 1, endTime: 3, speakerId: 'bai' },
      ],
      'single',
      {},
    );
    const lanes: SpeakerLaneChrome = {
      layoutOf: () => layout,
      modeOf: () => 'single',
      nameOf: (id) => (id === 'ada' ? '阿达' : id === 'bai' ? '白玛' : ''),
      menu: { recent: [], rest: [] },
      setMode: vi.fn(),
      cycle: vi.fn(),
      lock: vi.fn(),
      clearConflicts: vi.fn(),
      assign: vi.fn(),
      clear: vi.fn(),
    };
    const layers = [
      {
        id: 'tx',
        name: { zh: '转写' },
        units: [
          { id: 'u', startMs: 0, endMs: 2000, text: '甲', speakerId: 'ada' },
          { id: 'v', startMs: 1000, endMs: 3000, text: '乙', speakerId: 'bai' },
        ],
      },
    ];
    render(
      <DesktopTranscriptionLayerRows
        locale="zh-CN"
        layers={layers}
        tree={buildLayerTree(layers, [], emptyFold())}
        mainLayerId={null}
        renderMain={() => null}
        onToggleGroup={vi.fn()}
        onCollapse={vi.fn()}
        onExpand={vi.fn()}
        compact={false}
        duration={10}
        zoomPxPerSec={10}
        scrollLeftPx={0}
        focus={null}
        editing={null}
        createLayerId={null}
        createFrame={null}
        bodyDraft={null}
        preview={null}
        onRowMenu={vi.fn()}
        onRowResize={vi.fn()}
        onPick={vi.fn()}
        onEditBody={vi.fn()}
        onComposeBody={vi.fn()}
        onCommitBody={vi.fn()}
        onStopEdit={vi.fn()}
        onCreate={vi.fn()}
        lanes={lanes}
      />,
    );
    expect(screen.getByText('1 处')).toBeTruthy();
    expect(screen.getAllByTestId('speaker-name').map((node) => node.textContent)).toEqual([
      '阿达',
      '白玛',
    ]);
  });

  it('lists recent speakers first and keeps clear at the speaker level', () => {
    render(
      <DesktopTranscriptionEdgeChrome
        locale="zh-CN"
        place={null}
        start=""
        end=""
        saved={false}
        hasMedia={false}
        tip={null}
        edgeFocus={null}
        conflicts={{ start: null, end: null }}
        stale={null}
        menu={{ x: 0, y: 0, canLink: false, skipped: false }}
        deletePrompt={null}
        onRebase={vi.fn()}
        onDiscardDraft={vi.fn()}
        onDropStale={vi.fn()}
        onEdit={vi.fn()}
        onFlush={vi.fn()}
        onCloseMenu={vi.fn()}
        onLink={vi.fn()}
        onClearText={vi.fn()}
        onToggleSkip={vi.fn()}
        onAskDelete={vi.fn()}
        onCancelDelete={vi.fn()}
        onConfirmDelete={vi.fn()}
        speakers={{
          recent: [
            { id: 'a', name: '阿达' },
            { id: 'b', name: '白玛' },
          ],
          rest: [{ id: 'd', name: '达瓦' }],
          currentId: 'a',
          onAssign: vi.fn(),
          onClear: vi.fn(),
        }}
      />,
    );
    expect(screen.queryByRole('menuitem', { name: '白玛' })).toBeNull();
    fireEvent.mouseEnter(screen.getByRole('menuitem', { name: '会话人' }));
    fireEvent.mouseEnter(screen.getByRole('menuitem', { name: '说话人' }));
    expect(screen.getByRole('menuitem', { name: '清除' })).toBeEnabled();
    fireEvent.mouseEnter(screen.getByRole('menuitem', { name: '指派' }));
    const items = screen.getAllByRole('menuitem').map((node) => node.textContent);
    const speaker = items.indexOf('阿达  当前');
    expect(items.slice(speaker, speaker + 3)).toEqual(['阿达  当前', '白玛', '达瓦']);
  });
});
