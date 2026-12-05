import { createHash, randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import { copyFile } from 'node:fs/promises';
import path from 'node:path';

const ESCAPE = 'media path escapes the project folder';
const code = (error: unknown) =>
  error !== null && typeof error === 'object' && 'code' in error ? error.code : undefined;
const identity = (file: string) => {
  const stat = fs.lstatSync(file, { bigint: true });
  return `${stat.dev}:${stat.ino}`;
};
export const assetBytesHash = (bytes: Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex');

/** Every managed parent is checked, including paths which already exist. */
export function managedAssetPath(folder: string, relpath: string, createParents = false): string {
  if (!/^(media|sources|attachments\/(objects|tmp))\/[A-Za-z0-9_.-]+$/.test(relpath))
    throw new Error(ESCAPE);
  const parts = relpath.split('/');
  if (parts.some((part) => part === '.' || part === '..')) throw new Error(ESCAPE);
  let parent = fs.realpathSync(folder);
  for (const part of parts.slice(0, -1)) {
    parent = path.join(parent, part);
    if (createParents && !fs.existsSync(parent)) fs.mkdirSync(parent);
    const info = fs.lstatSync(parent);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error(ESCAPE);
  }
  const file = path.join(parent, parts.at(-1)!);
  try {
    const info = fs.lstatSync(file);
    if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1) throw new Error(ESCAPE);
  } catch (error) {
    if (code(error) !== 'ENOENT') throw error;
  }
  return file;
}

export function hashAssetFile(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    fs.createReadStream(file)
      .on('data', (chunk) => hash.update(chunk))
      .on('error', reject)
      .on('end', () => resolve(hash.digest('hex')));
  });
}

function prepare(folder: string, relpath: string) {
  const root = fs.realpathSync(folder);
  const rootIdentity = identity(root);
  const target = managedAssetPath(root, relpath, true);
  const parentIdentity = identity(path.dirname(target));
  const temp = relpath.startsWith('attachments/')
    ? managedAssetPath(root, `attachments/tmp/${randomUUID()}`, true)
    : path.join(path.dirname(target), `.${path.basename(target)}.${randomUUID()}.partial`);
  return {
    target,
    temp,
    recheck() {
      if (
        identity(root) !== rootIdentity ||
        identity(path.dirname(target)) !== parentIdentity ||
        managedAssetPath(root, relpath) !== target
      )
        throw new Error(ESCAPE);
    },
  };
}

function syncFile(file: string): void {
  const fd = fs.openSync(file, 'r+');
  try {
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

function removeOwnTemp(file: string, owner: string): void {
  try {
    if (identity(file) === owner) fs.unlinkSync(file);
  } catch (error) {
    if (code(error) !== 'ENOENT') throw error;
  }
}

/** No overwrite fallback: a failed link leaves the existing target and original untouched. */
function publish(prepared: ReturnType<typeof prepare>, digest: string): void {
  prepared.recheck();
  try {
    fs.linkSync(prepared.temp, prepared.target);
  } catch (error) {
    if (code(error) !== 'EEXIST') throw error;
    prepared.recheck();
    if (assetBytesHash(fs.readFileSync(prepared.target)) !== digest)
      throw new Error('media hash does not match');
    return;
  }
  if (identity(prepared.temp) !== identity(prepared.target)) throw new Error(ESCAPE);
  fs.unlinkSync(prepared.temp);
  prepared.recheck();
}

export function publishManagedBytes(folder: string, relpath: string, bytes: Uint8Array): void {
  const prepared = prepare(folder, relpath);
  const digest = assetBytesHash(bytes);
  const fd = fs.openSync(prepared.temp, 'wx', 0o600);
  const owner = identity(prepared.temp);
  try {
    try {
      fs.writeFileSync(fd, bytes);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    if (assetBytesHash(fs.readFileSync(prepared.temp)) !== digest)
      throw new Error('media hash does not match');
    publish(prepared, digest);
  } finally {
    removeOwnTemp(prepared.temp, owner);
  }
}

export async function copyManagedAsset(
  folder: string,
  relpath: string,
  source: string,
  digest: string,
): Promise<void> {
  const info = fs.lstatSync(source);
  if (!info.isFile() || info.isSymbolicLink()) throw new Error('media file is missing');
  const sourceIdentity = identity(source);
  const prepared = prepare(folder, relpath);
  let owner: string | undefined;
  try {
    await copyFile(source, prepared.temp, fs.constants.COPYFILE_EXCL);
    owner = identity(prepared.temp);
    syncFile(prepared.temp);
    if (identity(source) !== sourceIdentity || (await hashAssetFile(prepared.temp)) !== digest)
      throw new Error('media hash does not match');
    publish(prepared, digest);
  } finally {
    if (owner !== undefined) removeOwnTemp(prepared.temp, owner);
  }
}
