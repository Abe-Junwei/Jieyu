import { lstatSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { copyManagedAsset, hashAssetFile } from './projectAssetFiles';

const AUDIO_EXTENSIONS = new Set([
  '.wav',
  '.mp3',
  '.m4a',
  '.aac',
  '.flac',
  '.ogg',
  '.aiff',
  '.aif',
  '.caf',
  '.mp4',
]);

export interface CopiedRecording {
  relpath: string;
  sha256: string;
  filename: string;
}

/** Copy an audio file into `media/<sha256><ext>`. Same bytes are reused; a hash clash is refused. */
export async function copyRecordingIntoProject(
  folder: string,
  sourcePath: string,
): Promise<CopiedRecording> {
  const info = lstatSync(sourcePath);
  if (!info.isFile() || info.isSymbolicLink()) throw new Error('media file is missing');
  const source = realpathSync(sourcePath);
  const ext = path.extname(source).toLowerCase();
  if (!AUDIO_EXTENSIONS.has(ext)) throw new Error('media file is missing');
  const sha256 = await hashAssetFile(source);
  const filename = path.basename(source);
  const relpath = `media/${sha256}${ext}`;
  await copyManagedAsset(folder, relpath, source, sha256);
  return { relpath, sha256, filename };
}
