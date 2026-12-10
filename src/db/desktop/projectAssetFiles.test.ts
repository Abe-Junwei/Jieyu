import {
  existsSync,
  fsyncSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { copyFile } from 'node:fs/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  assetBytesHash,
  copyManagedAsset,
  publishManagedBytes,
  stageManagedAsset,
} from './projectAssetFiles';

vi.mock('node:fs/promises', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:fs/promises')>();
  return { ...original, copyFile: vi.fn(original.copyFile) };
});
vi.mock('node:fs', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:fs')>();
  return { ...original, linkSync: vi.fn(original.linkSync), fsyncSync: vi.fn(original.fsyncSync) };
});

const roots: string[] = [];
function folder() {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-asset-publication-'));
  roots.push(root);
  return root;
}
afterEach(() => {
  vi.mocked(copyFile).mockReset();
  vi.mocked(linkSync).mockReset();
  vi.mocked(fsyncSync).mockReset();
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots.length = 0;
});

describe('managed file publication', () => {
  it('fails without a rename fallback when no-replace publication is unavailable', () => {
    const root = folder(),
      bytes = Buffer.from('original'),
      digest = assetBytesHash(bytes);
    vi.mocked(linkSync).mockImplementationOnce(() => {
      throw Object.assign(new Error('unsupported link'), { code: 'ENOTSUP' });
    });
    expect(() => publishManagedBytes(root, `media/${digest}.wav`, bytes)).toThrow(
      'unsupported link',
    );
    expect(readdirSync(join(root, 'media'))).toEqual([]);
  });

  it('publishes A completely while B is deliberately paused halfway through copying the same hash', async () => {
    const root = folder(),
      source = join(folder(), 'source.wav');
    const bytes = Buffer.alloc(128 * 1024, 11),
      digest = assetBytesHash(bytes);
    writeFileSync(source, bytes);
    let startB!: () => void, resumeB!: () => void;
    const bStarted = new Promise<void>((resolve) => {
      startB = resolve;
    });
    const aPublished = new Promise<void>((resolve) => {
      resumeB = resolve;
    });
    let bTemporary = '';
    vi.mocked(copyFile)
      .mockImplementationOnce(async (_source, temporary) => {
        writeFileSync(temporary, bytes, { flag: 'wx' });
        await bStarted;
      })
      .mockImplementationOnce(async (_source, temporary) => {
        bTemporary = String(temporary);
        writeFileSync(temporary, bytes.subarray(0, bytes.length / 2), { flag: 'wx' });
        startB();
        await aPublished;
        writeFileSync(temporary, bytes.subarray(bytes.length / 2), { flag: 'a' });
      });
    const relpath = `media/${digest}.wav`;
    const a = copyManagedAsset(root, relpath, source, digest);
    const b = copyManagedAsset(root, relpath, source, digest);
    try {
      await a;
      expect(readFileSync(bTemporary).length).toBe(bytes.length / 2);
      expect(readFileSync(join(root, relpath))).toEqual(bytes);
    } finally {
      resumeB();
      await Promise.allSettled([a, b]);
    }
    await b;
    expect(readFileSync(join(root, relpath))).toEqual(bytes);
    expect(readFileSync(source)).toEqual(bytes);
    expect(readdirSync(join(root, 'media'))).toEqual([`${digest}.wav`]);
  });

  it.each(['media', 'sources', 'attachments/objects'])(
    'reuses verified %s bytes and never overwrites a conflicting final file',
    (dir) => {
      const root = folder(),
        bytes = Buffer.from('complete original'),
        hash = assetBytesHash(bytes);
      const relpath = `${dir}/${hash}`;
      publishManagedBytes(root, relpath, bytes);
      publishManagedBytes(root, relpath, bytes);
      const original = readFileSync(join(root, relpath));
      expect(() => publishManagedBytes(root, relpath, Buffer.from('conflict'))).toThrow(
        'hash does not match',
      );
      expect(readFileSync(join(root, relpath))).toEqual(original);
      expect(readdirSync(join(root, dir))).toEqual([hash]);
      if (dir.startsWith('attachments/'))
        expect(readdirSync(join(root, 'attachments/tmp'))).toEqual([]);
    },
  );

  it('refuses changed source bytes before publication and removes its private partial', async () => {
    const root = folder(),
      source = join(folder(), 'take.wav');
    const original = Buffer.from('before copy'),
      digest = assetBytesHash(original);
    writeFileSync(source, original);
    writeFileSync(source, 'changed before copy');
    await expect(copyManagedAsset(root, `media/${digest}.wav`, source, digest)).rejects.toThrow(
      'hash does not match',
    );
    expect(existsSync(join(root, `media/${digest}.wav`))).toBe(false);
    expect(readdirSync(join(root, 'media'))).toEqual([]);
    expect(readFileSync(source, 'utf8')).toBe('changed before copy');
  });

  it('refuses symbolic and hard-linked targets without changing their bytes', () => {
    const root = folder(),
      outside = join(folder(), 'original');
    writeFileSync(outside, 'outside');
    mkdirSync(join(root, 'media'));
    symlinkSync(outside, join(root, 'media/symbolic'));
    linkSync(outside, join(root, 'media/hard'));
    for (const leaf of ['symbolic', 'hard'])
      expect(() => publishManagedBytes(root, `media/${leaf}`, Buffer.from('replacement'))).toThrow(
        'path escapes',
      );
    expect(readFileSync(outside, 'utf8')).toBe('outside');
    expect(readdirSync(join(root, 'media')).sort()).toEqual(['hard', 'symbolic']);
  });

  it('refuses a symbolic managed parent and traversal without publishing outside the project', () => {
    const root = folder(),
      outside = folder();
    symlinkSync(outside, join(root, 'sources'));
    for (const relpath of ['sources/hash.eaf', '../outside', 'media/../outside'])
      expect(() => publishManagedBytes(root, relpath, Buffer.from('bytes'))).toThrow(
        'path escapes',
      );
    expect(readdirSync(outside)).toEqual([]);
  });
});

describe('staged managed files', () => {
  it('keeps a verified private copy until confirmation and discards cancellation', async () => {
    const root = folder(),
      source = join(folder(), 'source.txt');
    writeFileSync(source, 'original');
    const digest = assetBytesHash(Buffer.from('original'));
    const staged = await stageManagedAsset(root, `attachments/objects/${digest}`, source, digest);
    writeFileSync(source, 'later edit');
    staged.verify();
    expect(staged.byteSize).toBe(8);
    expect(readdirSync(join(root, 'attachments/objects'))).toEqual([]);
    staged.discard();
    staged.discard();
    expect(readdirSync(join(root, 'attachments/tmp'))).toEqual([]);
    expect(readFileSync(source, 'utf8')).toBe('later edit');
  });

  it('retains published bytes after discard and permits verification and retry', async () => {
    const root = folder(),
      source = join(folder(), 'source.txt');
    writeFileSync(source, 'original');
    const digest = assetBytesHash(Buffer.from('original'));
    const staged = await stageManagedAsset(root, `attachments/objects/${digest}`, source, digest);
    staged.publish();
    staged.discard();
    staged.verify();
    staged.publish();
    expect(readFileSync(join(root, `attachments/objects/${digest}`), 'utf8')).toBe('original');
    expect(readdirSync(join(root, 'attachments/tmp'))).toEqual([]);
  });

  it('refuses a candidate whose private bytes changed before confirmation', async () => {
    const root = folder(),
      source = join(folder(), 'source.txt');
    writeFileSync(source, 'original');
    const digest = assetBytesHash(Buffer.from('original'));
    const staged = await stageManagedAsset(root, `attachments/objects/${digest}`, source, digest);
    const temporary = readdirSync(join(root, 'attachments/tmp'))[0]!;
    writeFileSync(join(root, 'attachments/tmp', temporary), 'damaged');
    expect(() => staged.publish()).toThrow('hash does not match');
    staged.discard();
    expect(readdirSync(join(root, 'attachments/objects'))).toEqual([]);
  });

  it.skipIf(process.platform === 'win32')(
    'publishes and reconnects a read-only source without changing it',
    async () => {
      const root = folder();
      const source = join(folder(), 'source.wav');
      const bytes = Buffer.from('read-only source');
      const digest = assetBytesHash(bytes);
      const relpath = `media/${digest}.wav`;
      writeFileSync(source, bytes, { mode: 0o444 });
      await copyManagedAsset(root, relpath, source, digest);
      expect(readFileSync(join(root, relpath))).toEqual(bytes);
      rmSync(join(root, relpath));
      const staged = await stageManagedAsset(root, relpath, source, digest);
      try {
        expect(staged.reconnect()).toBe(false);
        expect(readFileSync(join(root, relpath))).toEqual(bytes);
        expect(readFileSync(source)).toEqual(bytes);
        expect(statSync(source).mode & 0o777).toBe(0o444);
      } finally {
        staged.discard();
      }
    },
  );

  it('preserves corrupt original bytes separately when reconnecting the same hash', async () => {
    const root = folder(),
      source = join(folder(), 'source.txt');
    writeFileSync(source, 'original');
    const digest = assetBytesHash(Buffer.from('original')),
      relpath = `attachments/objects/${digest}`;
    publishManagedBytes(root, relpath, Buffer.from('damaged'));
    const staged = await stageManagedAsset(root, relpath, source, digest);
    expect(() => staged.publish()).toThrow('hash does not match');
    expect(staged.reconnect()).toBe(true);
    staged.discard();
    staged.verify();
    expect(staged.reconnect()).toBe(false);
    expect(readFileSync(join(root, relpath), 'utf8')).toBe('original');
    const preserved = readdirSync(join(root, 'attachments/objects')).find((name) =>
      name.includes('.corrupt-'),
    )!;
    expect(readFileSync(join(root, 'attachments/objects', preserved), 'utf8')).toBe('damaged');
  });
});

it('rejects mixed bytes when the source changes during candidate copying', async () => {
  const root = folder(),
    source = join(folder(), 'changing.wav');
  const original = Buffer.alloc(128 * 1024, 11),
    digest = assetBytesHash(original);
  writeFileSync(source, original);
  vi.mocked(copyFile).mockImplementationOnce(async (_source, temporary) => {
    writeFileSync(temporary, original.subarray(0, original.length / 2), { flag: 'wx' });
    writeFileSync(source, Buffer.alloc(original.length, 22));
    writeFileSync(temporary, readFileSync(source).subarray(original.length / 2), { flag: 'a' });
  });
  await expect(
    stageManagedAsset(root, `attachments/objects/${digest}`, source, digest),
  ).rejects.toThrow('hash does not match');
  expect(readdirSync(join(root, 'attachments/objects'))).toEqual([]);
  expect(readdirSync(join(root, 'attachments/tmp'))).toEqual([]);
  expect(readFileSync(source)).toEqual(Buffer.alloc(original.length, 22));
});

it('refuses a candidate when disk flush fails and preserves the user source without publishing partial bytes', async () => {
  const root = folder(),
    source = join(folder(), 'input.wav'),
    bytes = Buffer.from('original');
  writeFileSync(source, bytes);
  const digest = assetBytesHash(bytes);
  vi.mocked(fsyncSync).mockImplementationOnce(() => {
    throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
  });
  await expect(
    stageManagedAsset(root, `attachments/objects/${digest}`, source, digest),
  ).rejects.toThrow('disk full');
  expect(readFileSync(source)).toEqual(bytes);
  expect(readdirSync(join(root, 'attachments/objects'))).toEqual([]);
  expect(readdirSync(join(root, 'attachments/tmp'))).toEqual([]);
});
