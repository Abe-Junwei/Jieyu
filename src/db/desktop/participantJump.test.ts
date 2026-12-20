import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { image } from './historyCoverage.assets';
import { assetBytesHash } from './projectAssetFiles';
import { holdAssetFile } from './projectAssetReferences';
import { callDesktopSessionWithVerifiedFiles } from './desktopCall';
import type { ParticipantDetail } from './participantTypes';

it.each(['image', 'media'])(
  'checks original bytes across a jump that restores a %s and its consent link',
  async (kind) => {
    const f = fixture(),
      scopeId = f.projectScope;
    const state = () =>
      f.call<{ epoch: number; current: string; revisions: Record<string, number> }>(
        'history.readSummary',
        { scopeId },
      );
    function jump(frameId: string) {
      const { epoch, revisions } = state();
      return callDesktopSessionWithVerifiedFiles(f.sessionId, 'history.jump', {
        scopeId,
        epoch,
        revisions,
        target: { kind: 'after', frameId },
        operationId: randomUUID(),
      });
    }
    const initial = state();
    const bytes = Buffer.from('fixture');
    let mediaId = '';
    const addMedia = () => {
      writeFileSync(join(f.folder, 'two.wav'), bytes);
      mediaId = f.call<{ id: string }>('media.create', {
        relpath: 'two.wav',
        sha256: assetBytesHash(bytes),
        duration: 2,
      }).id;
      return (
        f.db.prepare('SELECT id FROM project_assets WHERE media_id=?').get(mediaId) as {
          id: string;
        }
      ).id;
    };
    const assetId = kind === 'image' ? await image(f) : addMedia();
    const detail = (id: string | null) => f.call<ParticipantDetail>('participants.detail', { id });
    const { data, basis, assets } = detail(null);
    const evidence = [
      { assetId, sha256: assets.find((a) => a.id === assetId)!.sha256, startMs: null, endMs: null },
    ];
    const { id } = f.call<{ id: string }>('participants.save', {
      operationId: randomUUID(),
      id: null,
      action: 'save',
      basis,
      data: { ...data, evidence },
    });
    const after = state();
    if (mediaId !== '') {
      const release = holdAssetFile(f.db, { kind: 'media', id: mediaId });
      try {
        await expect(jump(initial.current)).resolves.toMatchObject({ status: 'blocked' });
        expect(state()).toEqual(after);
      } finally {
        release();
      }
    }
    await jump(initial.current);
    expect(f.db.prepare('SELECT id FROM project_assets WHERE id=?').get(assetId)).toBeUndefined();
    if (mediaId !== '') {
      writeFileSync(join(f.folder, 'two.wav'), 'changed');
      await expect(jump(after.current)).rejects.toThrow();
      expect(state().current).toBe(initial.current);
      writeFileSync(join(f.folder, 'two.wav'), bytes);
    }
    await jump(after.current);
    expect(detail(id).data.evidence).toEqual(evidence);
    for (const direction of ['undo', 'undo', 'redo', 'redo'] as const)
      f.call('history.' + direction, f.request(scopeId, direction, randomUUID()));
    f.reopen();
    expect(detail(id).data.evidence).toEqual(evidence);
  },
);
