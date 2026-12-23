import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';

export type Read = (offset: number, length: number) => Buffer;
type Tracks = { video: boolean; audio: boolean };
type Element = { id: number | string; body: number; end: number };

function* children(
  readElement: (start: number, end: number) => Element,
  start: number,
  end: number,
) {
  while (start < end) {
    const element = readElement(start, end);
    if (element.end > end || element.end <= start || element.body > element.end)
      throw new Error('invalid media container');
    yield element;
    start = element.end;
  }
}

function findType(entries: Iterable<Element>, id: Element['id']) {
  for (const entry of entries) if (entry.id === id) return entry;
  return undefined;
}

function bmffTracks(read: Read, end: number): Tracks | undefined {
  const boxes = (from: number, to: number) =>
    children(
      (start, parentEnd) => {
        const header = read(start, 8);
        const size32 = header.readUInt32BE(0);
        const extended = size32 === 1;
        const body = start + (extended ? 16 : 8);
        const size = extended ? Number(read(start + 8, 8).readBigUInt64BE()) : size32;
        if (!Number.isSafeInteger(start + size)) throw new Error('invalid box size');
        return {
          id: header.toString('latin1', 4, 8),
          body,
          end: size === 0 ? parentEnd : start + size,
        };
      },
      from,
      to,
    );
  const movie = findType(boxes(0, end), 'moov');
  if (!movie) return;
  let video = false;
  let audio = false;
  for (const track of boxes(movie.body, movie.end)) {
    if (track.id !== 'trak') continue;
    const media = findType(boxes(track.body, track.end), 'mdia');
    if (!media) return;
    const handler = findType(boxes(media.body, media.end), 'hdlr');
    if (!handler || handler.end - handler.body < 12) return;
    const type = read(handler.body + 8, 4).toString('ascii');
    if (type === 'vide') video = true;
    if (type === 'soun') audio = true;
  }
  return video || audio ? { video, audio } : undefined;
}

export function ebmlTracks(
  read: Read,
  end: number,
  format: 'webm' | 'matroska',
): Tracks | undefined {
  function vint(start: number, id: boolean) {
    const first = read(start, 1)[0]!;
    const length = Math.clz32(first) - 23;
    if (length > (id ? 4 : 8)) throw new Error('invalid EBML header');
    let value = BigInt(id ? first : first & (0xff >> length));
    for (const byte of read(start + 1, length - 1)) value = (value << 8n) | BigInt(byte);
    return { length, value, unknown: !id && value === (1n << BigInt(length * 7)) - 1n };
  }
  const elements = (from: number, to: number) =>
    children(
      (start, parentEnd) => {
        const id = vint(start, true);
        const size = vint(start + id.length, false);
        const body = start + id.length + size.length;
        const last =
          size.unknown && id.value === 0x18538067n ? parentEnd : body + Number(size.value);
        if (!Number.isSafeInteger(last) || (size.unknown && id.value !== 0x18538067n))
          throw new Error('invalid EBML element size');
        return { id: Number(id.value), body, end: last };
      },
      from,
      to,
    );
  const header = findType(elements(0, end), 0x1a45dfa3);
  if (!header || header.body > header.end) return;
  const doc = findType(elements(header.body, header.end), 0x4282);
  if (
    !doc ||
    doc.end - doc.body !== format.length ||
    read(doc.body, format.length).toString() !== format
  )
    return;
  const segment = findType(elements(header.end, end), 0x18538067);
  if (!segment) return;
  const tracks = findType(elements(segment.body, segment.end), 0x1654ae6b);
  if (!tracks) return;
  let video = false;
  let audio = false;
  for (const entry of elements(tracks.body, tracks.end)) {
    if (entry.id !== 0xae) continue;
    const type = findType(elements(entry.body, entry.end), 0x83);
    if (!type || type.end - type.body !== 1) return;
    const value = read(type.body, 1)[0];
    if (value === 1) video = true;
    if (value === 2) audio = true;
  }
  return video || audio ? { video, audio } : undefined;
}

/** Bounded, synchronous header inspection. Unsupported or truncated files remain unknown. */
export function scanMedia<T>(
  source: string | Uint8Array,
  inspect: (read: Read, size: number) => T,
): T | null {
  let fd: number | undefined;
  try {
    let size = source.length;
    if (typeof source === 'string') {
      fd = openSync(source, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      const stat = fstatSync(fd);
      if (!stat.isFile() || stat.nlink !== 1) return null;
      size = stat.size;
    }
    // ponytail: bound synchronous metadata reads per file. Unusual layouts remain unknown.
    let budget = 256;
    const read: Read = (offset, length) => {
      if (offset < 0 || length < 0 || length > 256 || offset + length > size || --budget < 0)
        throw new Error('media metadata outside scan bounds');
      if (typeof source !== 'string') return Buffer.from(source.subarray(offset, offset + length));
      const buffer = Buffer.alloc(length);
      if (length > 0 && readSync(fd!, buffer, 0, length, offset) !== length)
        throw new Error('truncated media container');
      return buffer;
    };
    return inspect(read, size);
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** Catalogue classification uses container headers. The media decoder validates playback. */
export function readAssetMediaContainer(
  source: string | Uint8Array,
  hint: string,
): { mimeType: string; hasAudioTrack: boolean } | null {
  // RAW qualification belongs to the SDK, not the BMFF browser-preview path.
  if (hint === 'video/x-blackmagic-raw' || hint === 'video/x-red-r3d') return null;
  return scanMedia(source, (read, size) => {
    const header = read(0, 8);
    if (header.readUInt32BE(0) === 0x1a45dfa3) {
      const tracks = ebmlTracks(read, size, 'webm');
      if (!tracks) return null;
      return { mimeType: tracks.video ? 'video/webm' : 'audio/webm', hasAudioTrack: tracks.audio };
    }
    const box = header.toString('latin1', 4, 8);
    if (
      box !== 'ftyp' &&
      (hint !== 'video/quicktime' || !['moov', 'mdat', 'wide', 'free'].includes(box))
    )
      return null;
    const tracks = bmffTracks(read, size);
    if (!tracks) return null;
    return {
      mimeType: tracks.video
        ? hint === 'video/quicktime'
          ? 'video/quicktime'
          : 'video/mp4'
        : 'audio/mp4',
      hasAudioTrack: tracks.audio,
    };
  });
}

/** Only recognized raster and media signatures can receive a serving capability. */
export function previewFormat(
  source: string | Uint8Array,
  hint: string,
): {
  previewKind: 'image' | 'audio' | 'video' | null;
  mimeType: string | null;
} {
  const bytes = Buffer.alloc(16);
  if (typeof source === 'string') {
    const fd = openSync(source, 'r');
    try {
      readSync(fd, bytes, 0, bytes.length, 0);
    } finally {
      closeSync(fd);
    }
  } else bytes.set(source.subarray(0, bytes.length));
  const ascii = bytes.toString('ascii');
  let mimeType: string | null = null;
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
    mimeType = 'image/png';
  else if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) mimeType = 'image/jpeg';
  else if (ascii.startsWith('GIF87a') || ascii.startsWith('GIF89a')) mimeType = 'image/gif';
  else if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP') mimeType = 'image/webp';
  else if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WAVE') mimeType = 'audio/wav';
  else if (ascii.startsWith('fLaC')) mimeType = 'audio/flac';
  else if (ascii.startsWith('OggS')) mimeType = 'audio/ogg';
  else if (ascii.startsWith('ID3') || (bytes[0] === 255 && ((bytes[1] ?? 0) & 0xe0) === 0xe0))
    mimeType = 'audio/mpeg';
  else if (ascii.startsWith('FORM') && ['AIFF', 'AIFC'].includes(ascii.slice(8, 12)))
    mimeType = 'audio/aiff';
  else mimeType = readAssetMediaContainer(source, hint)?.mimeType ?? null;
  return {
    mimeType,
    previewKind:
      mimeType !== null && mimeType.startsWith('image/')
        ? 'image'
        : mimeType !== null && mimeType.startsWith('video/')
          ? 'video'
          : mimeType !== null
            ? 'audio'
            : null,
  };
}
