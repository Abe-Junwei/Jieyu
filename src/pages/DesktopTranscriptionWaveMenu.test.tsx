/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { DesktopTranscriptionWaveMenu, waveMenuUnitAt } from './DesktopTranscriptionWaveMenu';

it('shows one skip action, no selection heading, and keeps speaker actions in the submenu', () => {
  const toggle = vi.fn();
  const props = {
    locale: 'zh-CN' as const,
    menu: { x: 20, y: 20, time: 0, unitId: 'a' },
    units: [
      { id: 'a', startTime: 0, endTime: 1 },
      { id: 'b', startTime: 1, endTime: 2, skipProcessing: true },
    ],
    selectedUnitIds: ['a', 'b'],
    onClose: vi.fn(),
    onPlayFrom: vi.fn(),
    onToggleSkip: toggle,
    onDelete: vi.fn(),
    onSplit: vi.fn(),
    canMerge: () => false,
    onMerge: vi.fn(),
    speakers: {
      recent: [{ id: 's', name: '掌声' }],
      rest: [],
      currentId: null,
      onAssign: vi.fn(),
      onCreate: vi.fn(),
      onClear: vi.fn(),
    },
  };
  const view = render(<DesktopTranscriptionWaveMenu {...props} />);
  expect(screen.queryByText(/已选/)).toBeNull();
  expect(screen.queryByRole('menuitem', { name: '拆分句段' })).toBeNull();
  expect(screen.queryByRole('menuitem', { name: /取消.*跳过/ })).toBeNull();
  expect(screen.queryByRole('menuitem', { name: '掌声' })).toBeNull();
  fireEvent.click(screen.getByRole('menuitem', { name: '跳过所选 2 段的处理' }));
  expect(toggle).toHaveBeenCalledWith('a', true);
  view.rerender(
    <DesktopTranscriptionWaveMenu
      {...props}
      units={props.units.map((unit) => ({ ...unit, skipProcessing: true }))}
    />,
  );
  expect(screen.queryByRole('menuitem', { name: '跳过所选 2 段的处理' })).toBeNull();
  fireEvent.click(screen.getByRole('menuitem', { name: '取消所选 2 段的跳过处理' }));
  expect(toggle).toHaveBeenLastCalledWith('a', false);
  fireEvent.mouseEnter(screen.getByRole('menuitem', { name: '会话人' }));
  fireEvent.mouseEnter(screen.getByRole('menuitem', { name: '说话人' }));
  fireEvent.mouseEnter(screen.getByRole('menuitem', { name: '指派' }));
  expect(screen.getByRole('menuitem', { name: '掌声' })).toBeTruthy();
  expect(screen.getByRole('menuitem', { name: '新建并指派…' })).toBeTruthy();
  cleanup();
});

it('shows range review completion only for a marked segment with a clear handler', () => {
  const clear = vi.fn();
  const props = {
    locale: 'zh-CN' as const,
    menu: { x: 20, y: 20, time: 0, unitId: 'a' },
    units: [{ id: 'a', startTime: 0, endTime: 1, sourceRangeReviewRequired: true }],
    onClose: vi.fn(),
    onPlayFrom: vi.fn(),
    onToggleSkip: vi.fn(),
    onDelete: vi.fn(),
    onSplit: vi.fn(),
    canMerge: () => false,
    onMerge: vi.fn(),
    onClearRangeReview: clear,
  };
  const view = render(<DesktopTranscriptionWaveMenu {...props} />);
  fireEvent.click(screen.getByRole('menuitem', { name: '完成范围复核' }));
  expect(clear).toHaveBeenCalledWith('a');
  view.rerender(
    <DesktopTranscriptionWaveMenu {...props} units={[{ id: 'a', startTime: 0, endTime: 1 }]} />,
  );
  expect(screen.queryByRole('menuitem', { name: '完成范围复核' })).toBeNull();
  cleanup();
});

it('ignores layout-only spans in wave gaps, even for selected or marked units', () => {
  const units = [
    { id: 'a', startTime: 0, endTime: 1 },
    { id: 'pending', startTime: 1, endTime: 3, timed: false },
    { id: 'b', startTime: 3, endTime: 4, timed: true },
  ];
  const target = document.createElement('span');
  expect(waveMenuUnitAt(units, 2, target, 'pending')).toBeNull();
  target.dataset.waveUnit = 'pending';
  expect(waveMenuUnitAt(units, 2, target, null)).toBeNull();
  expect(waveMenuUnitAt(units, 3, target, 'pending')).toBe('b');
  expect(waveMenuUnitAt(units, 0, target, null)).toBe('a');
});
