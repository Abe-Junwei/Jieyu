import { expect, it } from 'vitest';
import { proxyRoutes } from './videoProxyTimeline';

it.each([
  ['darwin', 'prores', 'bt709', false, true],
  ['win32', 'prores', 'bt709', false, false],
  ['linux', 'prores', 'bt709', false, false],
  ['darwin', 'prores', 'smpte2084', false, false],
  ['darwin', 'hevc', 'arib-std-b67', true, false],
  ['darwin', 'h264', 'bt709', true, true],
  ['win32', 'hevc', 'bt709', true, false],
  ['linux', 'h264', 'bt709', true, false],
] as const)(
  'proxy choices on %s for %s / %s',
  (platform, codec_name, color_transfer, remux, transcode) => {
    expect(proxyRoutes({ codec_name, color_transfer }, platform)).toEqual({ remux, transcode });
  },
);
