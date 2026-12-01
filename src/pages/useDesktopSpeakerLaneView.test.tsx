// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useDesktopSpeakerLaneView } from './useDesktopSpeakerLaneView';

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
});
function setup() {
  const units = [
    { id: 'a', startMs: 0, endMs: 1000, speakerId: 'ada' },
    { id: 'b', startMs: 500, endMs: 1500, speakerId: 'bai' },
    { id: 'outside', startMs: 2000, endMs: 2500, speakerId: 'ada' },
  ];
  const input = {
    sessionId: 'session',
    manuscriptId: 'clip',
    locks: {},
    layers: [
      { id: 'main', units },
      { id: 'translation', units },
    ],
    selectUnit: vi.fn(),
  };
  const initialProps: Parameters<typeof useDesktopSpeakerLaneView>[0] = input;
  const run = renderHook(useDesktopSpeakerLaneView, { initialProps });
  return { ...run, input };
}

it('keeps manual windows local while preserving cycles, selection and saved view preferences', () => {
  vi.useFakeTimers();
  const run = setup();
  act(() => run.result.current.cycle('main', 'a'));
  expect(run.input.selectUnit).toHaveBeenLastCalledWith({ id: 'b', startTime: 0.5, endTime: 1.5 });
  run.input.selectUnit.mockClear();
  const stored = { ...localStorage };
  act(() => run.result.current.toggleWindow('main', 'b'));
  expect(run.result.current.layouts.get('main')?.rowCount).toBe(2);
  expect(run.result.current.layouts.get('translation')?.rowCount).toBe(1);
  act(() => {
    vi.advanceTimersByTime(60000);
  });
  expect(run.result.current.layouts.get('main')?.rowCount).toBe(2);
  act(() => run.result.current.toggleWindow('main', 'b'));
  expect(run.result.current.layouts.get('main')?.cards.get('b')).toMatchObject({
    front: true,
    row: 0,
  });
  expect(run.result.current.layouts.get('main')?.cards.get('outside')?.front).toBe(true);
  expect(run.input.selectUnit).not.toHaveBeenCalled();
  expect({ ...localStorage }).toEqual(stored);
  act(() => run.result.current.toggleWindow('main', 'b'));
  run.rerender({ ...run.input, manuscriptId: 'other' });
  expect(run.result.current.layouts.get('main')?.rowCount).toBe(1);
  run.rerender(run.input);
  expect(run.result.current.layouts.get('main')?.rowCount).toBe(1);
});

it('clears windows on mode changes and reload without persisting them', () => {
  const run = setup();
  act(() => run.result.current.toggleWindow('main', 'a'));
  act(() => run.result.current.setMode('main', 'auto'));
  act(() => run.result.current.setMode('main', 'single'));
  expect(run.result.current.layouts.get('main')?.rowCount).toBe(1);
  act(() => run.result.current.toggleWindow('main', 'a'));
  run.unmount();
  const reopened = setup();
  expect(reopened.result.current.layouts.get('main')?.rowCount).toBe(1);
});

it('waits for the body guard and ignores a deferred toggle after changing manuscripts', () => {
  const run = setup();
  let proceed: (() => void) | undefined;
  run.rerender({
    ...run.input,
    beforeMetadata: (_ids, go) => {
      proceed = go;
    },
  });
  act(() => run.result.current.toggleWindow('main', 'a'));
  expect(run.result.current.layouts.get('main')?.rowCount).toBe(1);
  act(() => proceed?.());
  expect(run.result.current.layouts.get('main')?.rowCount).toBe(2);
  act(() => run.result.current.toggleWindow('main', 'a'));
  run.rerender({ ...run.input, manuscriptId: 'other' });
  act(() => proceed?.());
  expect(run.result.current.layouts.get('main')?.rowCount).toBe(1);
});
