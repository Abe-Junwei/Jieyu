import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, vi } from 'vitest';
import { fixture, tempFolder } from './historyCoverage.fixture';
import { desktopSessionEpoch } from './projectSession';
import { callDesktopSessionWithVerifiedFiles } from './desktopCall';
import { prepareAssetCandidate } from './projectAssetCandidates';
import { assetContentFile } from './projectAssetContent';
import { assetBytesHash } from './projectAssetFiles';
import { desktopMediaPlayUrl } from './mediaUrl';
import { manuscriptSource, resolveManuscriptSource } from './manuscriptSource';
import type { AssetSnapshot } from './projectAssets';
import type { ParticipantDetail, ParticipantEvidence } from './participantTypes';

// Synthetic EBML track headers. Electron separately verifies real VP8 + Opus bytes.
export function webm(video: boolean) {
  return Buffer.from(
    '1a45dfa3874282847765626d18538067ff1654ae6b' + (video ? '8aae83838101' : '85') + 'ae83838102',
    'hex',
  );
}

export function setup(video = true, bytes = webm(video)) {
  const f = fixture();
  const scope = {
    sessionId: f.sessionId,
    folder: f.folder,
    epoch: desktopSessionEpoch(),
    ownerId: 0,
  };
  const source = join(tempFolder('webm-'), video ? 'video.webm' : 'voice.weba');
  writeFileSync(source, bytes);
  const probe = vi.fn(async () => 2.008);
  const prepare = () =>
    prepareAssetCandidate(
      scope,
      source,
      () => true,
      async () => ({ status: 'unsupported-or-damaged' }),
      undefined,
      probe,
    );
  const read = (id: string | null = null) =>
    f.call<ParticipantDetail>('participants.detail', { id });
  const save = (entry: ParticipantEvidence) => {
    const { basis, data } = read();
    return callDesktopSessionWithVerifiedFiles(f.sessionId, 'participants.save', {
      operationId: randomUUID(),
      action: 'save',
      id: null,
      basis,
      data: { ...data, fields: { pseudonym: 'Water' }, evidence: [entry] },
    }) as Promise<{ id: string }>;
  };
  const add = (candidateId: string) =>
    f.call<AssetSnapshot>('assets.import', {
      candidateId,
      operationId: randomUUID(),
      choice: { kind: 'new', information: { displayName: 'Interview' } },
      association: null,
    }).asset;
  const step = (direction: 'undo' | 'redo') =>
    callDesktopSessionWithVerifiedFiles(
      f.sessionId,
      'history.' + direction,
      f.request(f.projectScope, direction, randomUUID()),
    );
  const interval = { sha256: assetBytesHash(bytes), startMs: 500, endMs: 1500 };
  const verify = (id: string) => {
    const media = assetContentFile(f.db, id);
    expect(media.durationSec).toBe(2.008);
    expect(f.call<{ id: string }[]>('media.list').some((m) => m.id === media.file.id)).toBe(false);
    expect(() => desktopMediaPlayUrl(f.sessionId, media.file.id, true)).toThrow('unavailable');
    expect(
      f.call<AssetSnapshot>('assets.get', { assetId: id }).asset.media_qualification_status,
    ).toBe('unsupported-or-damaged');
    expect(() => manuscriptSource(f.db, id)).toThrow('unavailable');
    expect(() => resolveManuscriptSource(f.db, { mediaId: media.file.id })).toThrow(
      /unavailable|ambiguous/,
    );
    expect(readFileSync(join(f.folder, media.relpath))).toEqual(bytes);
  };
  return { f, scope, source, probe, prepare, read, save, add, step, interval, verify };
}
