import { afterEach, expect, it, vi } from 'vitest';
import { inspectDesktopVideo } from './mediaVideo';
const { run } = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock('node:util', () => ({ promisify: () => run }));
afterEach(() => run.mockReset());

it.each([
  ['Stream #0:0(und): Video: h264\nStream #0:1: Audio: aac', true],
  ['Stream #0:0: Audio: pcm_s16le', false],
  [
    'Stream #0:0: Audio: mp3\nStream #0:1: Video: mjpeg (attached pic)\nStream mapping:\nOutput #0, null:\nStream #0:0: Video: wrapped_avframe',
    false,
  ],
] as const)(
  'identifies moving pictures from bounded input stream facts: %s',
  async (stderr, hasVideo) => {
    run.mockResolvedValueOnce({ stderr });
    expect(
      await inspectDesktopVideo('ffmpeg', 'capability.mp4', new AbortController().signal),
    ).toEqual({ hasVideo });
  },
);
it('returns unknown when facts or the decoder are unavailable', async () => {
  expect(await inspectDesktopVideo(null, 'capability.mp4', new AbortController().signal)).toEqual({
    hasVideo: null,
  });
  run.mockRejectedValueOnce(new Error('unavailable'));
  expect(
    await inspectDesktopVideo('ffmpeg', 'capability.mp4', new AbortController().signal),
  ).toEqual({ hasVideo: null });
});
it('rejects pre-cancelled inspection without launching a process', async () => {
  const controller = new AbortController();
  controller.abort();
  await expect(
    inspectDesktopVideo('ffmpeg', 'capability.mp4', controller.signal),
  ).rejects.toMatchObject({ name: 'AbortError' });
  expect(run).not.toHaveBeenCalled();
});
it('discards late stream facts after cancellation', async () => {
  const controller = new AbortController();
  run.mockImplementationOnce(async () => {
    controller.abort();
    return { stderr: 'Stream #0:0: Video: h264' };
  });
  await expect(
    inspectDesktopVideo('ffmpeg', 'capability.mp4', controller.signal),
  ).rejects.toMatchObject({ name: 'AbortError' });
});
