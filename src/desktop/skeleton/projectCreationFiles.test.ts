import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it, vi } from 'vitest';
import { syncPath } from './projectCreationFiles';

it('flushes Windows files with write access, preserves bytes and propagates file flush failures', () => {
  const root = fs.mkdtempSync(path.join(tmpdir(), 'jieyu-win-flush-'));
  const file = path.join(root, 'intent.json');
  fs.writeFileSync(file, 'keep');
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
  const open = fs.openSync.bind(fs);
  try {
    Object.defineProperty(process, 'platform', { value: 'win32' });
    // Model the Windows access requirements while retaining real file I/O and fsync.
    vi.spyOn(fs, 'openSync').mockImplementation((target, flags, mode) => {
      if (flags === 'r' || fs.lstatSync(target).isDirectory())
        throw Object.assign(new Error('flush handle refused'), { code: 'EACCES' });
      return open(target, flags, mode);
    });
    syncPath(file);
    syncPath(root);
    vi.restoreAllMocks();
    expect(fs.readFileSync(file, 'utf8')).toBe('keep');
    const failure = new Error('disk flush failed');
    vi.spyOn(fs, 'fsyncSync').mockImplementationOnce(() => {
      throw failure;
    });
    expect(() => syncPath(file)).toThrow(failure);
  } finally {
    Object.defineProperty(process, 'platform', platform);
    vi.restoreAllMocks();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
