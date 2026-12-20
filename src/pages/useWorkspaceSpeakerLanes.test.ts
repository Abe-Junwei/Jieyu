import { expect, it, vi } from 'vitest';
import { speakerMenuProps, type SpeakerLaneChrome } from './desktopSpeakerLanes';
import { useWorkspaceSpeakerLanes } from './useWorkspaceSpeakerLanes';
vi.mock('../ai/config/featureFlags', () => ({
  featureFlags: {
    desktopInterlocutorsEnabled: true,
    desktopTranscriptionBatchEditingEnabled: false,
  },
}));
vi.mock('./useDesktopTranscriptionLaneController', () => ({
  useDesktopTranscriptionLaneController: (value: unknown) => value,
}));
it('limits the menu and coverage to the clicked segment when batch editing is off', () => {
  const recipients = vi.fn();
  const chrome = { menu: { recent: [], rest: [] }, recipients } as unknown as SpeakerLaneChrome;
  const model = speakerMenuProps(
    chrome,
    [{ units: [{ id: 'a', speakerId: 'p' }, { id: 'b' }] }],
    { unitId: 'b', unitIds: ['a', 'b'] },
    vi.fn(),
  );
  expect(recipients).toHaveBeenCalledWith('b', ['b']);
  expect(model.speakers?.values).toEqual([null]);
});
it('pauses, centers and explicitly seeks even inside the active segment', () => {
  const playback = {
    isPlaying: true,
    togglePlayback: vi.fn(),
    seekTo: vi.fn(),
    centerUnit: vi.fn(),
  };
  const selection = { selectUnit: vi.fn() };
  const assemble = useWorkspaceSpeakerLanes as unknown as (...args: unknown[]) => {
    selectUnit: (unit: unknown) => void;
  };
  const controller = assemble(
    'view',
    {},
    null,
    selection,
    playback,
    { clearSelection: vi.fn() },
    {},
    {},
    vi.fn(),
  );
  const unit = { id: 'a', startTime: 12, endTime: 14 };
  controller.selectUnit(unit);
  expect(playback.togglePlayback).toHaveBeenCalledOnce();
  expect(playback.centerUnit).toHaveBeenCalledWith({ ...unit, text: '' });
  expect(selection.selectUnit).toHaveBeenCalledWith(unit, undefined, undefined, false);
  expect(playback.seekTo).toHaveBeenCalledWith(12);
});
