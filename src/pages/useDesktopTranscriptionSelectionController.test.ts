/** @vitest-environment jsdom */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { setTranscriptionPlaybackClock } from '../hooks/transcription/transcriptionPlaybackClock';
import { useDesktopTranscriptionSelectionController } from './useDesktopTranscriptionSelectionController';

describe('useDesktopTranscriptionSelectionController', () => {
  it('drops disappeared targets on reload and clears the entire set when the layer changes', () => {
    const { result, rerender } = renderHook(
      ({ key, unitIds }) => useDesktopTranscriptionSelectionController(null, { key, unitIds }),
      {
        initialProps: { key: 'm/l1', unitIds: ['a', 'b', 'c'] },
      },
    );
    act(() =>
      result.current.selectUnits(['a', 'b', 'c'].map((id, startTime) => ({ id, startTime }))),
    );
    rerender({ key: 'm/l1', unitIds: ['a', 'c'] });
    expect(result.current.selectedUnitIds).toEqual(['a', 'c']);
    rerender({ key: 'm/l2', unitIds: ['a', 'c'] });
    expect(result.current.selectedUnitIds).toEqual([]);
  });

  it('toggles an explicit target and selects the ordered range from its anchor', () => {
    const { result } = renderHook(() => useDesktopTranscriptionSelectionController(null));
    const rows = ['a', 'b', 'c'].map((id, startTime) => ({ id, startTime }));
    act(() => result.current.selectUnit(rows[0]!));
    act(() =>
      result.current.selectUnit(rows[2]!, { metaKey: true, ctrlKey: false, shiftKey: false }, rows),
    );
    expect(result.current.selectedUnitIds).toEqual(['a', 'c']);
    act(() =>
      result.current.selectUnit(rows[2]!, { metaKey: true, ctrlKey: false, shiftKey: false }, rows),
    );
    expect(result.current.selectedUnitIds).toEqual(['a']);
    act(() =>
      result.current.selectUnit(rows[0]!, { metaKey: false, ctrlKey: false, shiftKey: true }, rows),
    );
    expect(result.current.selectedUnitIds).toEqual(['a', 'b', 'c']);
  });

  it('keeps modifiers within one structural row and resets the range anchor on row changes', () => {
    const { result } = renderHook(() => useDesktopTranscriptionSelectionController(null));
    const main = ['a', 'b'].map((id, startTime) => ({ id, startTime }));
    const child = ['c', 'd', 'e'].map((id, startTime) => ({ id, startTime }));
    const command = { metaKey: true, ctrlKey: false, shiftKey: false };
    const shift = { metaKey: false, ctrlKey: false, shiftKey: true };
    act(() => result.current.selectUnit(main[0]!, undefined, main));
    act(() => result.current.selectUnit(child[0]!, command, child));
    expect(result.current.selectedUnitIds).toEqual(['c']);
    act(() => result.current.selectUnit(child[2]!, shift, child));
    expect(result.current.selectedUnitIds).toEqual(['c', 'd', 'e']);
    act(() => result.current.selectUnit(child[1]!, command, child));
    expect(result.current.selectedUnitIds).toEqual(['c', 'e']);
    act(() => result.current.selectUnit(main[1]!, shift, main));
    expect(result.current.selectedUnitIds).toEqual(['b']);
    act(() => result.current.selectUnit(main[0]!, shift, main));
    expect(result.current.selectedUnitIds).toEqual(['a', 'b']);
  });

  it('preserves a playhead already inside the selected text segment', () => {
    setTranscriptionPlaybackClock(1.5);
    const { result } = renderHook(() => useDesktopTranscriptionSelectionController(null));
    const seek = vi.fn();
    result.current.seekToRef.current = seek;
    act(() => result.current.selectUnit({ id: 'u', startTime: 1, endTime: 2 }));
    expect(seek).not.toHaveBeenCalled();
    setTranscriptionPlaybackClock(0);
  });
  it('starts from the located unit and seeks when another unit is selected', () => {
    const seek = vi.fn();
    const { result } = renderHook(() => useDesktopTranscriptionSelectionController('u-b'));
    result.current.seekToRef.current = seek;

    expect(result.current.selectedUnitId).toBe('u-b');
    act(() => result.current.selectUnit({ id: 'u-a', startTime: 1.25 }));
    expect(result.current.selectedUnitId).toBe('u-a');
    expect(seek).toHaveBeenCalledWith(1.25);

    act(() => result.current.clearSelection());
    expect(result.current.selectedUnitId).toBeNull();
  });
});

it('context selection preserves the selected set or replaces it in one action outside the set', () => {
  const { result } = renderHook(() => useDesktopTranscriptionSelectionController(null));
  act(() =>
    result.current.selectUnits([
      { id: 'a', startTime: 0 },
      { id: 'b', startTime: 1 },
    ]),
  );
  act(() => expect(result.current.contextUnit({ id: 'b', startTime: 1 })).toEqual(['a', 'b']));
  expect(result.current.selectedUnitIds).toEqual(['a', 'b']);
  act(() => expect(result.current.contextUnit({ id: 'c', startTime: 2 })).toEqual(['c']));
  expect(result.current.selectedUnitIds).toEqual(['c']);
});
