import path from 'node:path';

export const ASSET_MIME_BY_EXTENSION: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.aiff': 'audio/aiff',
  '.aif': 'audio/aiff',
  '.caf': 'audio/x-caf',
  '.opus': 'audio/ogg',
  '.wma': 'audio/x-ms-wma',
  '.weba': 'audio/webm',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.wmv': 'video/x-ms-wmv',
  '.mpeg': 'video/mpeg',
  '.mpg': 'video/mpeg',
  '.3gp': 'video/3gpp',
  '.mov': 'video/quicktime',
  '.m4v': 'video/mp4',
  '.braw': 'video/x-blackmagic-raw',
  '.r3d': 'video/x-red-r3d',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
};

// Format 53 requires a filename. Only a recognised container suffix survives.
// QuickTime sources may be stored under a managed .mp4 path.
export function mediaStorageLabel(filename: string, relpath: string): string {
  for (const value of [filename, relpath]) {
    const extension = path.posix.extname(value).toLowerCase();
    if (/^(audio|video)\//.test(ASSET_MIME_BY_EXTENSION[extension] ?? ''))
      return 'media' + extension;
  }
  return 'media.bin';
}
