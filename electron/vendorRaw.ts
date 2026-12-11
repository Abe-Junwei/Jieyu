import { app } from 'electron';
import { execFile } from 'node:child_process';
import { closeSync, openSync, readSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { parseNativeTimeline, proresRawHelper } from './proresRaw';
import type { DesktopMediaProbe } from '../src/desktop/mediaQualification';

const run = promisify(execFile);
export function vendorRawKind(file: string, filename = file): 'braw' | 'red' | null {
  const extension = path.extname(filename).toLowerCase();
  if (extension === '.braw') return 'braw';
  if (extension === '.r3d') return 'red';
  let fd: number | undefined;
  try {
    fd = openSync(file, 'r');
    const bytes = Buffer.alloc(12);
    if (readSync(fd, bytes, 0, bytes.length, 0) !== bytes.length) return null;
    if (['RED1', 'RED2'].includes(bytes.toString('ascii', 4, 8))) return 'red';
    return null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

export async function vendorRawTimeline(
  action: 'probe' | 'prepare',
  file: string,
  folder: string,
  signal: AbortSignal,
  filename = file,
) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const helper = proresRawHelper(path.join(root, 'electron/dist/vendorRawHelper'));
  const kind = vendorRawKind(file, filename);
  // Installer delivery and vendor redistribution remain outside this development slice.
  if (app.isPackaged || !helper || !kind) throw new Error('vendor RAW unavailable');
  const sdk = path.join(root, '.tmp/raw-third-party');
  const runtime =
    kind === 'braw'
      ? path.join(sdk, 'Blackmagic_RAW_SDK_MacOS_6.0.0/BlackmagicRawAPI.framework/BlackmagicRawAPI')
      : path.join(sdk, 'RED_SDK_MacOS_9.2.1');
  const { stdout } = await run(helper, [action, file, folder, kind, runtime], {
    timeout: 120_000,
    maxBuffer: 20 * 1024 * 1024,
    signal,
    windowsHide: true,
  });
  return parseNativeTimeline(stdout);
}

export async function probeVendorRaw(
  file: string,
  signal: AbortSignal,
  filename = file,
): Promise<DesktopMediaProbe | null> {
  if (!vendorRawKind(file, filename)) return null;
  try {
    const facts = await vendorRawTimeline('probe', file, '', signal, filename);
    return {
      status: facts.audio.length ? 'ready' : 'ready-video-only',
      durationSec: facts.duration,
    };
  } catch {
    signal.throwIfAborted();
    return { status: 'unsupported-or-damaged' };
  }
}
