import { recordingAudioName, recordingTextName } from './__tests__/historyFixtures';
import { captureCoverage } from './historyCoverage.cases';
import * as transcription from '../../desktop/projectTranscription';
import { expect, vi } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { readEffect } from './historyCoverage.queries';
import { change } from './historyCoverage.layers';
import type { VerifyCoverageEffect } from './historyCoverage.cases';

function pair(f: ReturnType<typeof fixture>) {
  return {
    hostLayerId: f.a.unit.layerId,
    kind: 'voice',
    audioName: recordingAudioName,
    textName: recordingTextName,
  };
}
async function clip() {
  const f = fixture();
  const { audioLayerId: layerId } = f.call<{ audioLayerId: string }>(
    'recordings.createPair',
    pair(f),
  );
  const unitId = f.a.unit.id;
  const { audioId, fileId } = await f.call<{ audioId: string; fileId: string }>(
    'recordings.attach',
    { unitId, layerId, mimeType: 'audio/wav', bytes: Buffer.from('audio'), operationId: 'clip' },
  );
  return { f, unitId, layerId, audioId, fileId };
}
export const coverageScenarios = {
  'recordings.transcribe|create|desktop:call': async (verify) => {
    const { f, unitId, layerId, audioId } = await clip();
    const target = f.call<{ id: string }>('layers.create', {
      manuscriptId: f.a.scope.slice(11),
      key: 'target',
      name: { und: 'Target' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    });
    const params = { unitId, layerId, audioId, targetLayerId: target.id, createUnit: true };
    const list = () => f.call<{ id: string }[]>('units.list', { layerId: target.id });
    const c = change(f, params, () => list().length, 1, 'create');
    const model = vi
      .spyOn(transcription, 'transcribeWavClip')
      .mockResolvedValue({ text: 'heard', model: 'local', modelVersion: '1' });
    expect(await verify(c.effect)).toEqual({ textLayerId: target.id });
    const created = list()[0]!.id;
    const read = () => f.call('units.readTextDraft', { unitId: created, textLayerId: target.id });
    expect(read()).toMatchObject({ rawInput: 'heard', baseBody: '' });
    const saved = c.effect.capture();
    expect(await f.call('recordings.transcribe', c.effect.input)).toEqual({
      textLayerId: target.id,
    });
    expect(model).toHaveBeenCalledTimes(1);
    c.replay(() => expect(c.effect.capture()).toEqual(saved));
    expect(list()).toMatchObject([{ id: created }]);
    expect(read()).toMatchObject({ rawInput: 'heard', baseBody: '' });
  },
  'recordings.transcribe|write|desktop:call': async (verify) => {
    const { f, unitId, layerId, audioId } = await clip();
    const textLayerId = f.a.unit.layerId;
    const input = {
      unitId,
      layerId,
      audioId,
      targetLayerId: textLayerId,
      confirmHost: true,
      operationId: 'recognize',
    };
    const read = () =>
      f.call<{ rawInput: string } | null>('units.readTextDraft', { unitId, textLayerId });
    const model = vi
      .spyOn(transcription, 'transcribeWavClip')
      .mockResolvedValue({ text: 'heard', model: 'local', modelVersion: '1' });
    expect(read()).toBeNull();
    expect(
      await verify({
        db: f.db,
        sessionId: f.sessionId,
        input,
        capture: () => captureCoverage(f.db, read()?.rawInput, f.histories()),
        expected: { ...f.expected, value: 'heard' },
      }),
    ).toEqual({ textLayerId });
    expect(await f.call('recordings.transcribe', input)).toEqual({ textLayerId });
    expect(model).toHaveBeenCalledTimes(1);
    const draft = read();
    expect(draft).toMatchObject({ rawInput: 'heard', baseBody: 'A' });
    f.call('history.redo', f.request(f.b.scope, 'redo', 'redo-b'));
    f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-project'));
    expect(read()).toEqual(draft);
    f.reopen();
    expect(read()).toEqual(draft);
  },

  'recordings.attach|append|desktop:call': async (verify) => {
    const { f, unitId, layerId, audioId } = await clip();
    const list = () =>
      f.call<{ id: string }[]>('recordings.list', { layerId }).map((row) => row.id);
    const c = change(
      f,
      { unitId, layerId, mimeType: 'audio/wav', bytes: Buffer.from('second') },
      () => list().length,
      2,
      'recording',
    );
    const result = (await verify(c.effect)) as { audioId: string };
    expect(list()).toEqual([audioId, result.audioId]);
    const saved = c.effect.capture();
    expect(await f.call('recordings.attach', c.effect.input)).toEqual(result);
    c.replay(() => expect(c.effect.capture()).toEqual(saved));
    expect(list()).toEqual([audioId, result.audioId]);
  },
  'recordings.detach|first|desktop:call': async (verify) => {
    const { f, unitId, layerId, audioId, fileId } = await clip();
    const second = await f.call<{ audioId: string }>('recordings.attach', {
      unitId,
      layerId,
      mimeType: 'audio/wav',
      bytes: Buffer.from('second'),
      operationId: 'second',
    });
    const list = () =>
      f.call<{ id: string }[]>('recordings.list', { layerId }).map((row) => row.id);
    const c = change(f, { unitId, layerId, audioId }, list, [second.audioId], 'recording');
    expect(await verify(c.effect)).toEqual({ fileId });
    const saved = c.effect.capture();
    expect(await f.call('recordings.detach', c.effect.input)).toEqual({ fileId });
    c.replay(() => expect(c.effect.capture()).toEqual(saved));
  },
  'recordings.createPair|voice|desktop:call': (verify) => {
    const f = fixture();
    const c = change(
      f,
      pair(f),
      () => f.call<unknown[]>('layers.list', { manuscriptId: f.a.scope.slice(11) }).length,
      2,
    );
    expect(verify(c.effect)).toMatchObject({ audioLayerId: expect.any(String) });
    c.replay(() => f.call('recordings.createPair', c.effect.input));
  },
  'recordings.list|attached|desktop:call': async (verify) => {
    const { f, unitId, layerId, audioId, fileId } = await clip();
    expect(verify(readEffect(f, { layerId }))).toMatchObject([{ id: audioId, fileId, unitId }]);
    expect(f.call('recordings.list', { layerId })).toHaveLength(1);
  },
  'recordings.read|bytes|desktop:call': async (verify) => {
    const { f, unitId, layerId, audioId } = await clip();
    const input = { unitId, layerId, audioId };
    expect(await verify(readEffect(f, input))).toEqual({
      mimeType: 'audio/wav',
      bytes: Buffer.from('audio'),
    });
    expect(await f.call('recordings.read', input)).toMatchObject({ mimeType: 'audio/wav' });
  },
  'recordings.listTargets|host|desktop:call': async (verify) => {
    const { f, layerId } = await clip();
    const hostLayerId = f.a.unit.layerId;
    expect(verify(readEffect(f, { layerId }))).toMatchObject({
      manuscriptId: f.a.scope.slice(11),
      hostLayerId,
      targets: [{ id: hostLayerId, host: true }],
    });
    expect(f.call('recordings.listTargets', { layerId })).toMatchObject({
      contentType: 'transcription',
    });
  },
  'recordings.planTranscription|host|desktop:call': async (verify) => {
    const { f, unitId, layerId } = await clip();
    const input = { unitId, layerId, targetLayerId: f.a.unit.layerId };
    expect(verify(readEffect(f, input))).toMatchObject({ action: 'write', unitId, host: true });
    expect(f.call('recordings.planTranscription', input)).toMatchObject({
      textLayerId: input.targetLayerId,
    });
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void | Promise<void>>;
