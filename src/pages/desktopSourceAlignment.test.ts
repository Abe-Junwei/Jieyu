import { describe, expect, it } from 'vitest';
import {
  clampMediaRange,
  clampMediaSeconds,
  diagnoseSourceAlignment,
  errorMentions,
  dragOffset,
  formatOffsetMs,
  keyboardOffset,
  manuscriptEndAudition,
  outsideAudioBands,
  projectSourceRead,
} from './desktopSourceAlignment';

describe('desktop source alignment projection', () => {
  it('projects the view and leaves formal times negative-capable only on the copy', () => {
    const model = {
      units: [{ id: 'u', startMs: 100, endMs: 200, text: 'kept' }],
      layers: [
        {
          units: [
            { id: 'u', startMs: 100, endMs: 200 },
            { id: 'open', startMs: null, endMs: null },
          ],
          points: [{ id: 'p', timeMs: 100 }],
        },
      ],
    };
    const projected = projectSourceRead(model, -150);
    expect(projected?.units[0]).toMatchObject({ startMs: -50, endMs: 50, text: 'kept' });
    expect(projected?.layers[0]?.points[0]).toMatchObject({ timeMs: -50 });
    expect(projected?.layers[0]?.units[1]).toMatchObject({ startMs: null, endMs: null });
    expect(model.units[0]?.startMs).toBe(100);
    expect(model.layers[0]?.points[0]?.timeMs).toBe(100);
    expect(
      diagnoseSourceAlignment(model.layers[0]!.units, model.layers[0]!.points, -150, 5000),
    ).toMatchObject({
      crossing: 1,
      outside: 1,
      untimed: 1,
      fits: false,
    });
    expect(diagnoseSourceAlignment([{ startMs: 100, endMs: 200 }], [], 1000, 5000)).toMatchObject({
      contained: 1,
      fits: true,
    });
  });

  it('drags from the pointer, steps from the keyboard, and clamps playback onto the recording', () => {
    expect(dragOffset(0, 10, 110, 100)).toBe(1000);
    expect(dragOffset(40, 0, 5, 0)).toBe(40);
    expect(keyboardOffset(1000, -10)).toBe(990);
    expect(clampMediaSeconds(-3, 5)).toBe(0);
    expect(clampMediaSeconds(9, 5)).toBe(5);
    expect(clampMediaRange(-2, -0.2, 5)).toBeNull();
    expect(clampMediaRange(-1, 2, 5)).toEqual({ start: 0, end: 2 });
    expect(manuscriptEndAudition(12, 5)).toEqual({ start: 2, end: 5 });
    expect(
      outsideAudioBands(
        [
          { startMs: -400, endMs: 100 },
          { startMs: 0, endMs: 5400 },
        ],
        5000,
      ),
    ).toEqual({
      leadMs: 400,
      tailMs: 400,
    });
    expect(formatOffsetMs(580000)).toBe('+09:40');
    expect(formatOffsetMs(-1500)).toBe('−00:01.500');
  });

  it('recognizes a locked source inside an Electron IPC error', () => {
    const wrapped = new Error(
      "Error invoking remote method 'desktop:call': Error: manuscript transcription source is locked",
    );
    expect(errorMentions(wrapped, 'manuscript transcription source is locked')).toBe(true);
    expect(errorMentions(wrapped, 'edit outcome is unknown')).toBe(false);
    expect(
      errorMentions(
        new Error("Error invoking remote method 'desktop:call': Error: edit outcome is unknown"),
        'edit outcome is unknown',
      ),
    ).toBe(true);
  });
});
