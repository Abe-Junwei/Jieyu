/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DesktopTranscriptionSpeakerDirectory } from './DesktopTranscriptionSpeakerDirectory';
import {
  projectSpeakerView,
  transcriptionSelectionScope,
} from './desktopTranscriptionSpeakerFilter';
afterEach(cleanup);
it('searches directory names without changing the filter and keeps hidden search matches selected', () => {
  const onToggle = vi.fn(),
    onClear = vi.fn();
  render(
    <DesktopTranscriptionSpeakerDirectory
      locale="en-US"
      scopeKey="s/m"
      speakers={[
        { id: 'a', name: 'Alice' },
        { id: 'b', name: 'Bob' },
      ]}
      units={[
        { id: 'u', speakerId: 'a' },
        { id: 'u', speakerId: 'a' },
      ]}
      ids={['a']}
      onToggle={onToggle}
      onClear={onClear}
    />,
  );
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'BOB' } });
  expect(screen.queryByRole('checkbox', { name: /Alice/ })).toBeNull();
  expect(screen.getByRole('checkbox', { name: /Bob/ })).toBeTruthy();
  expect(onToggle).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('checkbox', { name: /Bob/ }));
  expect(onToggle).toHaveBeenCalledWith('b');
  fireEvent.click(screen.getByRole('button', { name: 'Show all speakers' }));
  expect(onClear).toHaveBeenCalledOnce();
});
it('projects all independent and associated rows while retaining layer identities and original times', () => {
  const a = { id: 'a', speakerId: 'one', startMs: 100, endMs: 500 };
  const b = { id: 'b', speakerId: 'two', startMs: 700, endMs: 1000 };
  const c = { id: 'c', speakerId: null, startMs: 1100, endMs: 1500 };
  const source = {
    units: [a, b, c],
    layers: [
      { id: 'root', units: [a, b, c], points: [] },
      { id: 'translation', units: [a, b, c], points: [] },
      { id: 'independent', units: [{ ...b, id: 'other' }], points: [] },
      { id: 'points', units: [], points: [{ id: 'p' }] },
    ],
  };
  const selected = projectSpeakerView(source, ['one', null]);
  expect(
    transcriptionSelectionScope('session', { ...selected, manuscriptId: 'm', layerId: 'root' }),
  ).toEqual({ key: 'session/m/root', unitIds: ['a', 'c'] });
  expect(selected.units).toEqual([a, c]);
  expect(selected.layers.map((layer) => layer.id)).toEqual(source.layers.map((layer) => layer.id));
  expect(selected.layers[1]!.units).toEqual([a, c]);
  expect(selected.layers[2]!.units).toEqual([]);
  expect(selected.layers[3]!.points).toEqual([]);
  expect(source.layers[3]!.points).toHaveLength(1);
  expect(projectSpeakerView(source, null)).toBe(source);
});
