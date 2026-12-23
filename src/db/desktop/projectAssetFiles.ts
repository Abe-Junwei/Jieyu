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
  if (
    !/^(media|sources|attachments\/(objects|tmp))\/[A-Za-z0-9_.-]+$/.test(relpath) &&
    !/^[^/\\\0]+\.(wav|mp3|m4a|aac|flac|ogg|aiff|aif|caf|mp4)$/i.test(relpath)
  )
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

export function assetFileStamp(absolute: string): string {
  const stat = fs.lstatSync(absolute, { bigint: true });
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1n)
    throw new Error('unsafe asset path');
  return `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
}
type FileDigest = { stamp: string; digest: string };
let verifiedDigests: Map<string, FileDigest> | undefined;
/** Scoped to a synchronous call only; no verification survives into another operation. */
export function withAssetFileDigests<T>(facts: ReadonlyMap<string, FileDigest>, run: () => T): T {
  const previous = verifiedDigests;
  verifiedDigests = new Map(facts);
  try {
    return run();
  } finally {
    verifiedDigests = previous;
  }
}
// Only an exact, newly published copy may extend the synchronous verification set.
export function verifyPublishedCopy(absolute: string, digest: string) {
  const stamp = assetFileStamp(absolute);
  if (hashAssetFileSync(absolute) !== digest || assetFileStamp(absolute) !== stamp)
    throw Error('asset copy changed');
  verifiedDigests?.set(absolute, { stamp, digest });
}
export function assertAssetFileDigest(absolute: string, expected: string): void {
  const stamp = assetFileStamp(absolute),
    verified = verifiedDigests?.get(absolute);
  if (verifiedDigests !== undefined) {
    if (!verified || verified.stamp !== stamp || verified.digest !== expected)
      throw new Error('asset content is corrupt or verification is stale');
  } else if (hashAssetFileSync(absolute) !== expected || assetFileStamp(absolute) !== stamp)
    throw new Error('asset content is corrupt');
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

export function hashAssetFileSync(file: string): string {
  const fd = fs.openSync(file, 'r'),
    hash = createHash('sha256'),
    buffer = Buffer.allocUnsafe(64 * 1024);
  try {
    for (;;) {
      const count = fs.readSync(fd, buffer, 0, buffer.length, null);
      if (count === 0) break;
      hash.update(buffer.subarray(0, count));
    }
    return hash.digest('hex');
  } finally {
    fs.closeSync(fd);
  }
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

export function syncStagedCopy(file: string): void {
  // Copies inherit the original mode. Only the private staging path is writable here.
  fs.chmodSync(file, 0o600);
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
type Rollback = (undo: () => void) => void;
function publish(prepared: ReturnType<typeof prepare>, digest: string, rollback?: Rollback): void {
  prepared.recheck();
  try {
    fs.linkSync(prepared.temp, prepared.target);
  } catch (error) {
    if (code(error) !== 'EEXIST') throw error;
    prepared.recheck();
    if (hashAssetFileSync(prepared.target) !== digest) throw new Error('media hash does not match');
    return;
  }
  if (identity(prepared.temp) !== identity(prepared.target)) throw new Error(ESCAPE);
  fs.unlinkSync(prepared.temp);
  prepared.recheck();
  if (rollback) {
    const stamp = assetFileStamp(prepared.target);
    rollback(() => {
      prepared.recheck();
      if (fs.existsSync(prepared.target) && assetFileStamp(prepared.target) === stamp)
        fs.unlinkSync(prepared.target);
    });
  }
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

export interface StagedAssetFile {
  byteSize: number;
  verify(): void;
  readPath(): string;
  publish(rollback?: Rollback): void;
  reconnect(targetRelpath?: string, rollback?: Rollback): boolean;
  discard(): void;
}
export async function stageManagedAsset(
  folder: string,
  relpath: string,
  source: string,
  digest: string,
): Promise<StagedAssetFile> {
  const info = fs.lstatSync(source);
  if (!info.isFile() || info.isSymbolicLink()) throw new Error('media file is missing');
  const sourceIdentity = identity(source),
    prepared = prepare(folder, relpath);
  let owner: string | undefined;
  try {
    await copyFile(source, prepared.temp, fs.constants.COPYFILE_EXCL);
    owner = identity(prepared.temp);
    syncStagedCopy(prepared.temp);
    if (identity(source) !== sourceIdentity || (await hashAssetFile(prepared.temp)) !== digest)
      throw new Error('media hash does not match');
    const tempOwner = owner;
    let published = false;
    const verify = () => {
      prepared.recheck();
      const file = published ? prepared.target : prepared.temp;
      if (!published && identity(file) !== tempOwner) throw new Error(ESCAPE);
      if (hashAssetFileSync(file) !== digest) throw new Error('media hash does not match');
    };
    return {
      byteSize: fs.statSync(prepared.temp).size,
      verify,
      readPath() {
        verify();
        return published ? prepared.target : prepared.temp;
      },
      publish(rollback) {
        verify();
        if (!published) {
          publish(prepared, digest, rollback);
          published = true;
        }
      },
      reconnect(targetRelpath = relpath, rollback) {
        verify();
        const repair = prepare(folder, targetRelpath);
        fs.copyFileSync(
          published ? prepared.target : prepared.temp,
          repair.temp,
          fs.constants.COPYFILE_EXCL,
        );
        const repairOwner = identity(repair.temp);
        try {
          syncStagedCopy(repair.temp);
          if (hashAssetFileSync(repair.temp) !== digest)
            throw new Error('media hash does not match');
          repair.recheck();
          // A fresh attachment keeps the original staging file available for receipt retries.
          if (rollback && targetRelpath === relpath) {
            publish(repair, digest, rollback);
            return false;
          }
          let preserved = false;
          if (fs.existsSync(repair.target) && hashAssetFileSync(repair.target) !== digest) {
            const previous = identity(repair.target),
              quarantine = `${repair.target}.corrupt-${randomUUID()}`;
            fs.linkSync(repair.target, quarantine);
            if (identity(repair.target) !== previous || identity(quarantine) !== previous)
              throw new Error(ESCAPE);
            fs.unlinkSync(repair.target);
            preserved = true;
          }
          publish(repair, digest, preserved ? undefined : rollback);
          if (targetRelpath === relpath) published = true;
          return preserved;
        } finally {
          removeOwnTemp(repair.temp, repairOwner);
        }
      },
      discard() {
        removeOwnTemp(prepared.temp, tempOwner);
      },
    };
  } catch (error) {
    if (owner !== undefined) removeOwnTemp(prepared.temp, owner);
    throw error;
  }
}
export async function copyManagedAsset(
  folder: string,
  relpath: string,
  source: string,
  digest: string,
): Promise<void> {
  const staged = await stageManagedAsset(folder, relpath, source, digest);
  try {
    staged.publish();
  } finally {
    staged.discard();
  }
}
