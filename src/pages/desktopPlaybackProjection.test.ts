import { expect, it } from 'vitest';
import { createPlaybackProjection } from './desktopTranscriptionSpeakerFilter';

it('shares projections only for the same source rows and keeps dependent text separate from time', () => {
  const main = [{ id: 'a', text: 'source', startMs: 10, endMs: 400, sortOrder: 1 }];
  const writing = [{ ...main[0]!, text: 'converted', startMs: 100, endMs: 300 }];
  const child = [{ ...main[0]!, id: 'child', startMs: 120, endMs: 240 }];
  const build = (units: typeof main) =>
    createPlaybackProjection(
      [
        { units },
        { tierType: 'symbolic-association', units: writing },
        { tierType: 'time-subdivision', units: child },
      ],
      { hasAudio: true, playbackSeconds: 1 },
    );
  const project = build(main);
  expect(project(main)).toBe(project(main));
  expect(project(writing)).toBe(project(writing));
  expect(project(writing)[0]).toMatchObject({ text: 'converted', startTime: 0.01, endTime: 0.4 });
  expect(project(child)[0]).toMatchObject({ startTime: 0.12, endTime: 0.24 });
  const changed = build([{ ...main[0]!, endMs: 500 }]);
  expect(changed(writing)[0]).toMatchObject({ text: 'converted', endTime: 0.5 });
  expect(changed([{ ...writing[0]!, text: 'edited' }])[0]?.text).toBe('edited');
});
