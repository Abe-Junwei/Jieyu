import { afterEach, expect, it, vi } from 'vitest';
import { probeDesktopMedia } from './mediaProbe';

const { run } = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock('node:util', () => ({ promisify: () => run }));
afterEach(() => run.mockReset());

function decoder(stdout: Buffer, stderr: string, error: Error | null = null) {
  if (error) run.mockRejectedValueOnce(Object.assign(error, { stderr: Buffer.from(stderr) }));
  else run.mockResolvedValueOnce({ stdout, stderr: Buffer.from(stderr) });
}
const signal = () => new AbortController().signal;

it('qualifies decoded audio using a sample-counted endpoint rather than the rounded banner', async () => {
  decoder(Buffer.alloc(32000), '  Duration: 01:02:03.25, start: 0.000');
  decoder(Buffer.alloc(32000), '');
  await expect(probeDesktopMedia('ffmpeg', 'video.mp4', signal())).resolves.toEqual({
    status: 'ready',
    durationSec: 3723.25,
  });
  const options = run.mock.calls[0]?.[2];
  expect(options).toMatchObject({ timeout: 15000, maxBuffer: 131072, windowsHide: true });
});

it('does not qualify empty, malformed PCM or unknown/zero duration', async () => {
  for (const bytes of [Buffer.alloc(0), Buffer.alloc(1)]) {
    decoder(bytes, '  Duration: 00:00:01.00');
    await expect(probeDesktopMedia('ffmpeg', 'bad.wav', signal())).resolves.toEqual({
      status: 'unsupported-or-damaged',
    });
  }
  for (const metadata of ['  Duration: N/A', '  Duration: 00:00:00.00']) {
    decoder(Buffer.alloc(320), metadata);
    await expect(probeDesktopMedia('ffmpeg', 'unknown.wav', signal())).resolves.toEqual({
      status: 'unknown-duration',
    });
  }
});

it('distinguishes absent audio, bad input and an unavailable decoder', async () => {
  decoder(Buffer.alloc(0), "Stream map '' matches no streams.", new Error('exit 1'));
  await expect(probeDesktopMedia('ffmpeg', 'silent.mp4', signal())).resolves.toEqual({
    status: 'no-audio',
  });
  decoder(Buffer.alloc(0), 'Invalid data found when processing input', new Error('exit 1'));
  await expect(probeDesktopMedia('ffmpeg', 'bad.mp4', signal())).resolves.toEqual({
    status: 'unsupported-or-damaged',
  });
  for (const error of [
    Object.assign(new Error('missing'), { code: 'ENOENT' }),
    Object.assign(new Error('timeout'), { killed: true }),
  ]) {
    decoder(Buffer.alloc(0), '', error);
    await expect(probeDesktopMedia('ffmpeg', 'a.wav', signal())).resolves.toEqual({
      status: 'unavailable',
    });
  }
  await expect(probeDesktopMedia(null, 'a.wav', signal())).resolves.toEqual({
    status: 'unavailable',
  });
});

it('propagates cancellation instead of treating a cancelled candidate as a failed file', async () => {
  const controller = new AbortController();
  controller.abort();
  await expect(probeDesktopMedia('ffmpeg', 'a.wav', controller.signal)).rejects.toMatchObject({
    name: 'AbortError',
  });
  expect(run).not.toHaveBeenCalled();
});

it('discards a late result after cancellation', async () => {
  const controller = new AbortController();
  run.mockImplementationOnce(async () => {
    controller.abort();
    return { stdout: Buffer.alloc(32000), stderr: Buffer.from('  Duration: 00:00:01.00') };
  });
  await expect(probeDesktopMedia('ffmpeg', 'a.wav', controller.signal)).rejects.toMatchObject({
    name: 'AbortError',
  });
});

it('keeps an estimated long recording when the end sample overshoots the last packet', async () => {
  decoder(Buffer.alloc(32000), '  Duration: 03:40:31.69, start: 0.000000, bitrate: 256 kb/s');
  decoder(Buffer.alloc(0), 'Invalid data found when processing input', new Error('exit 183'));
  await expect(probeDesktopMedia('ffmpeg', 'long.wav', signal())).resolves.toEqual({
    status: 'ready',
    durationSec: 13231.69,
  });
  decoder(Buffer.alloc(32000), '  Duration: 03:40:31.69, start: 0.000000, bitrate: 256 kb/s');
  decoder(Buffer.alloc(0), 'Invalid data found when processing input', new Error('exit 183'));
  await expect(probeDesktopMedia('ffmpeg', 'long.wav', signal(), 'audio')).resolves.toEqual({
    status: 'unknown-duration',
  });
});

it('keeps a 2.501-second source distinct from 2.500 seconds', async () => {
  decoder(Buffer.alloc(32000), '  Duration: 00:00:02.50, start: 0.000');
  decoder(Buffer.alloc(32032), '');
  await expect(probeDesktopMedia('ffmpeg', 'precise.wav', signal())).resolves.toEqual({
    status: 'ready',
    durationSec: 2.501,
  });
  expect(run.mock.calls[1]?.[1]).toContain('1.500000');
});

it('keeps ordinary video import available when audio ends early, while refusing an unverified audio endpoint', async () => {
  for (const basis of ['media', 'audio'] as const) {
    decoder(Buffer.alloc(32000), '  Duration: 00:00:03.00');
    decoder(Buffer.alloc(0), '');
    if (basis === 'audio') for (let i = 0; i < 32; i++) decoder(Buffer.alloc(0), '');
    await expect(probeDesktopMedia('ffmpeg', 'short-audio.mp4', signal(), basis)).resolves.toEqual(
      basis === 'audio' ? { status: 'unknown-duration' } : { status: 'ready', durationSec: 3 },
    );
  }
});

it.each(['media', 'source'] as const)(
  'retains the video timeline with a shorter decoded audio tail (%s)',
  async (basis) => {
    const banner =
      '  Duration: 00:00:02.00, start: 0.000\n  Stream #0:0: Video: h264\n  Stream #0:1: Audio: aac';
    decoder(Buffer.alloc(32000), banner);
    decoder(Buffer.alloc(8000), banner);
    await expect(
      probeDesktopMedia('ffmpeg', 'picture-2-audio-1.25.mp4', signal(), basis),
    ).resolves.toEqual({
      status: 'ready',
      durationSec: 2,
    });
  },
);

it('uses the decoded audio endpoint independently of picture duration', async () => {
  const banner = '  Duration: 00:00:02.00\n  Stream #0:0: Video: h264\n  Stream #0:1: Audio: aac';
  decoder(Buffer.alloc(32000), banner);
  decoder(Buffer.alloc(8000), banner);
  await expect(probeDesktopMedia('ffmpeg', 'short-audio.mp4', signal(), 'audio')).resolves.toEqual({
    status: 'ready',
    durationSec: 1.25,
  });
});

it('finds the actual audio endpoint through bounded windows when the picture tail has no PCM', async () => {
  const banner =
    '  Duration: 00:00:08.00\n  Stream #0:0: Video: h264\n  Stream #0:1: Audio: pcm_s16le';
  decoder(Buffer.alloc(32000), banner);
  decoder(Buffer.alloc(0), banner);
  decoder(Buffer.alloc(0), banner);
  decoder(Buffer.alloc(0), banner);
  decoder(Buffer.alloc(12000), banner);
  await expect(probeDesktopMedia('ffmpeg', 'short-audio.mov', signal(), 'audio')).resolves.toEqual({
    status: 'ready',
    durationSec: 1.25,
  });
  expect(run.mock.calls.at(-1)?.[1]).toContain('0.875000');
});
