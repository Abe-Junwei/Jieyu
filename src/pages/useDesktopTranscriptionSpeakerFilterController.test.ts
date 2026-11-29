/** @vitest-environment jsdom */
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { DesktopProjectRead } from '../app/desktopProjectReadPageAccess';
vi.mock('../ai/config/featureFlags', () => ({
  featureFlags: { desktopTranscriptionBatchEditingEnabled: true },
}));
import { useDesktopTranscriptionSpeakerFilterController } from './useDesktopTranscriptionSpeakerFilterController';
const a: DesktopProjectRead = {
  manuscripts: [],
  manuscriptId: 'a',
  layerId: null,
  units: [],
  layers: [],
  links: [],
  audioUrl: null,
};
const b = { ...a, manuscriptId: 'b' };
it('resets filters on each manuscript transition, including returning to the previous manuscript', () => {
  const { result, rerender } = renderHook(
    ({ model }) => {
      const filter = useDesktopTranscriptionSpeakerFilterController(null);
      return { filter, view: filter.project('s', model) };
    },
    { initialProps: { model: a } },
  );
  act(() => result.current.filter.toggle('speaker'));
  expect(result.current.view.ids).toEqual(['speaker']);
  rerender({ model: b });
  expect(result.current.view.ids).toBeNull();
  rerender({ model: a });
  expect(result.current.view.ids).toBeNull();
});
it('keeps rapid toggles and exposes the new view revision before queued writes can start', () => {
  const { result } = renderHook(() => {
    const filter = useDesktopTranscriptionSpeakerFilterController(null);
    return { filter, view: filter.project('s', a) };
  });
  const revision = result.current.view.revision;
  act(() => {
    result.current.filter.toggle('alpha');
    result.current.filter.toggle('beta');
  });
  expect(result.current.view.ids).toEqual(['alpha', 'beta']);
  expect(result.current.view.revision).toBeGreaterThan(revision);
  act(() => result.current.filter.clear());
  expect(result.current.view.ids).toBeNull();
});
