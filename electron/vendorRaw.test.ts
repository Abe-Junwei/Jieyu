import { beforeEach, expect, it, vi } from 'vitest';
import { probeVendorRaw } from './vendorRaw';
const { run, access, helper, app } = vi.hoisted(() => ({
  run: vi.fn(),
  access: vi.fn(),
  helper: vi.fn(),
  app: { isPackaged: false },
}));
vi.mock('electron', () => ({ app }));
vi.mock('node:util', () => ({ promisify: () => run }));
vi.mock('node:fs', async (original) => ({
  ...(await original<typeof import('node:fs')>()),
  accessSync: access,
}));
vi.mock('./proresRaw', async (original) => ({
  ...(await original<typeof import('./proresRaw')>()),
  proresRawHelper: helper,
}));
beforeEach(() => {
  vi.clearAllMocks();
  app.isPackaged = false;
  helper.mockReturnValue('/native-helper');
  access.mockImplementation(() => {});
});
it('reports a missing development helper as unavailable, not damaged footage', async () => {
  helper.mockReturnValue(null);
  expect(await probeVendorRaw('clip.r3d', new AbortController().signal)).toEqual({
    status: 'unavailable',
  });
  expect(run).not.toHaveBeenCalled();
});
it('keeps vendor decoding unavailable in packaged applications', async () => {
  app.isPackaged = true;
  expect(await probeVendorRaw('clip.r3d', new AbortController().signal)).toEqual({
    status: 'unavailable',
  });
  expect(run).not.toHaveBeenCalled();
});
it('reports a missing SDK runtime as unavailable', async () => {
  access.mockImplementation(() => {
    throw Object.assign(new Error('missing SDK'), { code: 'ENOENT' });
  });
  expect(await probeVendorRaw('clip.braw', new AbortController().signal)).toEqual({
    status: 'unavailable',
  });
  expect(run).not.toHaveBeenCalled();
});
it('rejects corrupt footage when the available decoder fails', async () => {
  run.mockRejectedValue(Object.assign(new Error('decode failed'), { code: 1 }));
  expect(await probeVendorRaw('clip.braw', new AbortController().signal)).toEqual({
    status: 'unsupported-or-damaged',
  });
});
it('qualifies the real decoder result rather than the filename', async () => {
  run.mockResolvedValue({ stdout: JSON.stringify({ duration: 2, end: 2, times: [0], audio: [] }) });
  expect(await probeVendorRaw('clip.R3D', new AbortController().signal)).toEqual({
    status: 'ready-video-only',
    durationSec: 2,
  });
});
it('discards a decoded result when its request was cancelled', async () => {
  const controller = new AbortController();
  run.mockImplementation(async () => {
    controller.abort();
    return { stdout: JSON.stringify({ duration: 2, end: 2, times: [0], audio: [] }) };
  });
  await expect(probeVendorRaw('clip.braw', controller.signal)).rejects.toMatchObject({
    name: 'AbortError',
  });
});
