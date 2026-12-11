import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { createProresRawProxy, parseNativeTimeline } from './proresRaw';

const run = promisify(execFile);
const root = process.cwd();
const hash = async (file: string) => {
  const digest = createHash('sha256');
  for await (const bytes of createReadStream(file)) digest.update(bytes);
  return digest.digest('hex');
};

for (const kind of ['braw', 'red'] as const) {
  it.skipIf(process.env.JIEYU_VENDOR_RAW_DEV_TEST !== '1')(
    `verifies real ${kind} decode, PCM, every output frame and unchanged source bytes`,
    async () => {
      const source =
        process.env[`JIEYU_${kind.toUpperCase()}_SAMPLE`] ??
        path.join(
          root,
          '.tmp/video-proxy-spike/originals',
          kind === 'braw' ? 'PYXIS-6K_IM_2.braw' : 'RED-build16-sample.R3D',
        );
      const scratch = mkdtempSync(path.join(tmpdir(), 'jieyu-sdk-roundtrip-'));
      const signal = AbortSignal.timeout(120_000);
      const helper = path.join(root, 'electron/dist/vendorRawHelper');
      const runtime = path.join(
        root,
        '.tmp/raw-third-party',
        kind === 'braw'
          ? 'Blackmagic_RAW_SDK_MacOS_6.0.0/BlackmagicRawAPI.framework/BlackmagicRawAPI'
          : 'RED_SDK_MacOS_9.2.1',
      );
      try {
        const digest = await hash(source);
        const duration = await createProresRawProxy({
          helper: path.join(root, 'electron/dist/proresRawHelper'),
          ffmpeg: path.join(root, '.tmp/desktop-ffmpeg-proxy-experiment/ffmpeg'),
          ffprobe: path.join(root, '.tmp/desktop-ffmpeg-proxy-experiment/ffprobe'),
          source,
          file: path.join(scratch, 'candidate.mp4'),
          scratch,
          signal,
          progress: () => {},
          prepare: async (folder) => {
            const { stdout } = await run(helper, ['prepare', source, folder, kind, runtime], {
              signal,
              maxBuffer: 20 * 1024 * 1024,
            });
            return parseNativeTimeline(stdout);
          },
        });
        expect(duration).toBeGreaterThan(0);
        expect(await hash(source)).toBe(digest);
        const broken = path.join(scratch, `damaged.${kind}`);
        writeFileSync(broken, 'invalid camera bytes');
        await expect(
          run(helper, ['probe', broken, '', kind, runtime], { signal }),
        ).rejects.toThrow();
      } finally {
        rmSync(scratch, { recursive: true, force: true });
      }
    },
    130_000,
  );
}
