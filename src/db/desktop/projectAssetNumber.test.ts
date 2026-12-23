import { describe, it, expect } from 'vitest';
import { originalNumberKind } from './projectAssetNumber';
import { previewFormat, readAssetMediaContainer } from './projectAssetVideoFormat';

const hex = (s: string) => Buffer.from(s, 'hex');

function avi(...types: string[]) {
  function chunk(tag: string, body: Buffer) {
    const header = Buffer.alloc(8);
    header.write(tag);
    header.writeUInt32LE(body.length, 4);
    return Buffer.concat([header, body, Buffer.alloc(body.length % 2)]);
  }
  const streams = types.map((type) =>
    chunk(
      'LIST',
      Buffer.concat([
        Buffer.from('strl'),
        chunk('strh', Buffer.concat([Buffer.from(type), Buffer.alloc(52)])),
      ]),
    ),
  );
  return chunk(
    'RIFF',
    Buffer.concat([
      Buffer.from('AVI '),
      chunk('JUNK', Buffer.of(0)),
      chunk('LIST', Buffer.concat([Buffer.from('hdrl'), ...streams])),
    ]),
  );
}
function matroska(...types: number[]) {
  const tracks = types.map((id) => Buffer.of(0xae, 0x83, 0x83, 0x81, id));
  return Buffer.concat([
    hex('1a45dfa38b428288'),
    Buffer.from('matroska'),
    hex('18538067ff1654ae6b'),
    Buffer.of(0x80 + 5 * types.length),
    ...tracks,
  ]);
}
function ogg(...codecs: string[]) {
  return Buffer.concat(
    codecs.map((codec, i) => {
      const page = Buffer.alloc(28);
      page.write('OggS');
      page[5] = 2;
      page.writeUInt32LE(i + 1, 14);
      page[26] = 1;
      page[27] = codec.length;
      return Buffer.concat([page, Buffer.from(codec, 'latin1')]);
    }),
  );
}
function asf(...streams: string[]) {
  const header = Buffer.alloc(30);
  hex('3026b2758e66cf11a6d900aa0062ce6c').copy(header);
  header.writeBigUInt64LE(BigInt(30 + 78 * streams.length), 16);
  header.writeUInt32LE(streams.length, 24);
  return Buffer.concat([
    header,
    ...streams.map((stream) => {
      const row = Buffer.alloc(78);
      hex('9107dcb7b7a9cf118ee600c00c205365').copy(row);
      row.writeBigUInt64LE(78n, 16);
      hex(stream).copy(row, 24);
      return row;
    }),
  ]);
}
const sound = '409e69f84d5bcf11a8fd00805f5c442b';
const picture = 'c0ef19bc4d5bcf11a8fd00805f5c442b';
const caf = hex(
  '636166660001000064657363000000000000002040e58880000000006c70636d0000000200000002000000010000000100000010',
);

describe('asset numbering inspects the original independently of preview rights', () => {
  it.each([
    ['silent AVI', avi('vids'), 'vid'],
    ['audio AVI', avi('auds'), 'aud'],
    ['mixed AVI', avi('auds', 'vids'), 'vid'],
    ['silent Matroska', matroska(1), 'vid'],
    ['mixed Matroska', matroska(2, 1), 'vid'],
    ['audio Matroska', matroska(2), 'aud'],
    ['MPEG-1 PS video', hex('000001ba2100010001c33367000001bb0009c333670021ffe0e0e6'), 'vid'],
    ['MPEG-2 PS video', hex('000001ba4400040004018666cff8000001bb0009c333670021ffe0e0e6'), 'vid'],
    ['MPEG-1 PS audio', hex('000001ba2100010001800813000001bb00098008130420ffc0c020'), 'aud'],
    ['Windows Media Audio', asf(sound), 'aud'],
    ['Windows Media Video', asf(sound, picture), 'vid'],
    ['Core Audio', caf, 'aud'],
  ] as const)('classifies %s without enabling preview', (_, bytes, expected) => {
    expect(originalNumberKind(bytes, 'application/octet-stream')).toBe(expected);
    expect(previewFormat(bytes, '')).toEqual({ previewKind: null, mimeType: null });
    expect(readAssetMediaContainer(bytes, '')).toBeNull();
    expect(originalNumberKind(bytes.subarray(0, -1), 'video/mp4')).toBe('res');
  });
  it.each([
    ['Theora', ogg('\x80theora'), 'vid'],
    ['Theora after audio', ogg('OpusHead', '\x80theora'), 'vid'],
    ['Opus', ogg('OpusHead'), 'aud'],
    ['Vorbis', ogg('\x01vorbis'), 'aud'],
    ['FLAC', ogg('\x7fFLAC'), 'aud'],
    ['opaque Ogg', ogg('unknown'), 'res'],
  ] as const)('uses Ogg stream identification for %s', (_, bytes, expected) => {
    expect(originalNumberKind(bytes, 'audio/ogg')).toBe(expected);
  });
  it.each([
    ['fake AVI', Buffer.from('RIFF0000AVI vids')],
    ['truncated Ogg', Buffer.from('OggS')],
    ['embedded codec name', ogg('xOpusHead')],
    ['subtitle Matroska', matroska(17)],
    ['unsupported ASF stream', asf('00'.repeat(16))],
    ['over budget', avi(...Array<string>(90).fill('auds'), 'vids')],
    ['misleading MIME', Buffer.from('not media')],
  ] as const)('leaves %s unresolved', (_, bytes) => {
    expect(originalNumberKind(bytes, 'video/quicktime')).toBe('res');
  });
});
