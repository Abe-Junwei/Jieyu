import { dirname, resolve, relative, isAbsolute, sep } from 'node:path';
import { realpathSync } from 'node:fs';
import type Database from 'better-sqlite3';
import type { AssetFile } from './projectAssetReferences';
import { assetFileStamp, managedAssetPath } from './projectAssetFiles';
import { previewFormat, scanMedia, ebmlTracks, type Read } from './projectAssetVideoFormat';

export type AssetNumberKind = 'img' | 'aud' | 'vid' | 'res';

// Resolve the stored original, never the user-editable asset name or playback duration.
export function assetNumberKind(
  db: InstanceType<typeof Database>,
  file: AssetFile,
): AssetNumberKind {
  if (file.kind === 'source') return 'res';
  const query =
    file.kind === 'media'
      ? 'SELECT relpath,filename FROM media WHERE id=?'
      : 'SELECT relpath,mime_type FROM attachment_files WHERE id=?';
  const row = db.prepare(query).get(file.id) as {
    relpath: string;
    filename?: string;
    mime_type?: string;
  };
  const database = (db.prepare('PRAGMA database_list').get() as { file: string }).file;
  if (database === '') throw Error('asset project folder missing');
  const folder = realpathSync(dirname(database));
  const path =
    file.kind === 'attachment'
      ? managedAssetPath(folder, row.relpath)
      : resolve(folder, row.relpath);
  const local = relative(folder, realpathSync(path));
  if (local === '' || isAbsolute(local) || local === '..' || local.startsWith('..' + sep))
    throw Error('media path escapes the project folder');
  const stamp = assetFileStamp(path);
  const hint = row.mime_type ?? (/\.mov$/i.test(row.filename ?? '') ? 'video/quicktime' : '');
  const kind = originalNumberKind(path, hint);
  if (assetFileStamp(path) !== stamp) throw Error('asset original changed');
  return kind;
}

// These extra container types are for numbering only. They grant no preview or playback access.
function aviKind(read: Read, size: number): AssetNumberKind {
  const end = read(4, 4).readUInt32LE() + 8;
  if (end > size) return 'res';
  function* chunks(from: number, to: number) {
    for (let at = from; at < to;) {
      const header = read(at, 8);
      const length = header.readUInt32LE(4);
      const body = at + 8;
      if (body + length > to) throw Error('invalid RIFF chunk');
      yield { tag: header.toString('latin1', 0, 4), body, length };
      at = body + length + (length % 2);
    }
  }
  function list(from: number, to: number, kind: string) {
    for (const c of chunks(from, to))
      if (c.tag === 'LIST' && c.length >= 4 && read(c.body, 4).toString() === kind) return c;
    return undefined;
  }
  const header = list(12, end, 'hdrl');
  if (!header) return 'res';
  let audio = false;
  for (const stream of chunks(header.body + 4, header.body + header.length)) {
    if (stream.tag !== 'LIST' || stream.length < 4 || read(stream.body, 4).toString() !== 'strl')
      continue;
    const first = stream.body + 4;
    for (const c of chunks(first, stream.body + stream.length)) {
      if (c.tag !== 'strh' || c.length < 48) continue;
      const type = read(c.body, 4).toString();
      if (type === 'vids') return 'vid';
      if (type === 'auds') audio = true;
      break;
    }
  }
  return audio ? 'aud' : 'res';
}

// Every logical stream has a beginning-of-stream page before the first data page.
function oggKind(read: Read, size: number): AssetNumberKind {
  let audio = false;
  for (let at = 0; at < size;) {
    const page = read(at, 27);
    if (page.toString('latin1', 0, 4) !== 'OggS' || page[4] !== 0) return 'res';
    if ((page[5]! & 2) === 0) break;
    if ((page[5]! & 1) !== 0) return 'res';
    const lace = read(at + 27, page[26]!);
    const packet = at + 27 + lace.length;
    at = packet + lace.reduce((sum, n) => sum + n, 0);
    if (at > size || lace.length === 0) return 'res';
    const codec = read(packet, Math.min(lace[0]!, 8)).toString('latin1');
    if (codec.startsWith('\x80theora')) return 'vid';
    if (
      ['OpusHead', '\x01vorbis', '\x7fFLAC', 'Speex   '].some((header) => codec.startsWith(header))
    )
      audio = true;
  }
  return audio ? 'aud' : 'res';
}

// Pack header followed by a system header with declared MPEG elementary stream IDs.
function programKind(read: Read, size: number): AssetNumberKind {
  const pack = read(0, 14);
  const code = pack[4]!;
  const offset = (code & 0xf1) === 0x21 ? 12 : (code & 0xc0) === 0x40 ? 14 + (pack[13]! & 7) : 0;
  const header = read(offset, 12);
  if (header.readUInt32BE() !== 0x1bb) return 'res';
  const end = offset + 6 + header.readUInt16BE(4);
  if (end > size || (end - offset - 12) % 3 !== 0) return 'res';
  let audio = false;
  for (let at = offset + 12; at < end; at += 3) {
    const stream = read(at, 3);
    if ((stream[1]! & 0xc0) !== 0xc0) return 'res';
    if ((stream[0]! & 0xf0) === 0xe0) return 'vid';
    if ((stream[0]! & 0xe0) === 0xc0) audio = true;
  }
  return audio ? 'aud' : 'res';
}

function asfKind(read: Read, size: number): AssetNumberKind {
  const end = Number(read(16, 8).readBigUInt64LE());
  if (end > size) return 'res';
  let audio = false;
  for (let at = 30; at < end;) {
    const header = read(at, 24);
    const length = Number(header.readBigUInt64LE(16));
    if (length < 24 || at + length > end) return 'res';
    if (header.toString('hex', 0, 16) === '9107dcb7b7a9cf118ee600c00c205365' && length >= 78) {
      const stream = read(at + 24, 16).toString('hex');
      if (stream === 'c0ef19bc4d5bcf11a8fd00805f5c442b') return 'vid';
      if (stream === '409e69f84d5bcf11a8fd00805f5c442b') audio = true;
    }
    at += length;
  }
  return audio ? 'aud' : 'res';
}

export function originalNumberKind(source: string | Uint8Array, hint: string): AssetNumberKind {
  const { previewKind, mimeType } = previewFormat(source, hint);
  if (previewKind === 'image') return 'img';
  if (previewKind === 'video') return 'vid';
  if (previewKind === 'audio' && mimeType !== 'audio/ogg') return 'aud';
  return (
    scanMedia<AssetNumberKind>(source, (read, size) => {
      const magic = read(0, 4);
      const type = magic.toString('latin1');
      if (type === 'OggS') return oggKind(read, size);
      if (type === 'RIFF' && read(8, 4).toString() === 'AVI ') return aviKind(read, size);
      if (
        type === 'caff' &&
        size >= 52 &&
        read(4, 16).toString('hex') === '00010000646573630000000000000020'
      ) {
        const description = read(20, 32);
        const rate = description.readDoubleBE();
        return Number.isFinite(rate) && rate > 0 && description.readUInt32BE(24) > 0
          ? 'aud'
          : 'res';
      }
      if (magic.readUInt32BE() === 0x1a45dfa3) {
        const tracks = ebmlTracks(read, size, 'matroska');
        return tracks?.video === true ? 'vid' : tracks?.audio === true ? 'aud' : 'res';
      }
      if (magic.readUInt32BE() === 0x1ba) return programKind(read, size);
      if (read(0, 16).toString('hex') === '3026b2758e66cf11a6d900aa0062ce6c')
        return asfKind(read, size);
      return 'res';
    }) ?? 'res'
  );
}
