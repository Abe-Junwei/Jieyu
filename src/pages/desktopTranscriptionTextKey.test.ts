import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { layerTextStore, textKey } from './desktopTranscriptionTextKey';
import { callDesktopFixture } from '../test/desktopLayerFixture';
import { callDesktopSession } from '../db/desktop/desktopCall';
import {
  openDesktopSession,
  closeDesktopSession,
  resetDesktopSessions,
} from '../db/desktop/projectSession';
import type { UnitTextBasis } from '../app/desktopProjectReadPageAccess';
it('refuses a cached A editor against B, then saves and reopens from the explicitly refreshed B', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'jieyu-editor-basis-'));
  try {
    const { sessionId } = openDesktopSession(dir, [dir]);
    const call = (method: string, args: unknown) =>
      callDesktopSession(sessionId, method as never, args as never);
    const manuscript = call('manuscripts.create', { title: { und: 'Synthetic' } }) as {
      id: string;
    };
    const layer = callDesktopFixture(sessionId, 'layers.create', {
      manuscriptId: manuscript.id,
      key: 'tx',
      name: { und: 'Text' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    }) as { id: string };
    const unit = call('units.create', {
      layerId: layer.id,
      text: 'A',
      startMs: 0,
      endMs: 1000,
    }) as { id: string };
    const basis = () =>
      call('units.prepareTextEdit', { unitId: unit.id, textLayerId: layer.id }) as UnitTextBasis;
    call('units.updateText', {
      unitId: unit.id,
      textLayerId: layer.id,
      text: 'B',
      draftBasis: basis(),
      operationId: 'external',
    });
    const read: Parameters<typeof layerTextStore>[0] = {
      prepareTextEdit: async () => basis(),
      saveText: async (unitId, text, operationId, textLayerId, _resolve, _notify, history) => {
        const saved = call('units.updateText', {
          unitId,
          textLayerId,
          text,
          operationId,
          draftBasis: history?.draftBasis,
        }) as { textBasis: UnitTextBasis };
        history?.onBasis?.(saved.textBasis);
        return 'saved';
      },
      persistTextDraft: async (unitId, rawInput, baseBody, textLayerId, captured) =>
        call('units.putTextDraft', { unitId, textLayerId, rawInput, ...captured, baseBody }),
      discardTextDraft: async () =>
        call('units.discardTextDraft', { unitId: unit.id, textLayerId: layer.id }),
      inspectTextSave: async () => 'not-submitted',
    };
    const adapter = layerTextStore(read);
    const key = textKey(layer.id, unit.id);
    await expect(adapter.store.prepare!(key, 'A')).rejects.toThrow('displayed text changed');
    expect(adapter.store.committedBasis(key)).toBeUndefined();
    expect(call('units.get', { id: unit.id })).toMatchObject({ text: 'B' });
    await adapter.store.prepare!(key, 'B', () => false);
    expect(adapter.store.committedBasis(key)).toBeUndefined();
    await adapter.store.prepare!(key, 'B');
    await adapter.store.persist({ unitId: key, baseBody: 'B', rawInput: 'B!' });
    expect(call('units.readTextDraft', { unitId: unit.id, textLayerId: layer.id })).toMatchObject({
      baseBody: 'B',
      rawInput: 'B!',
    });
    await adapter.save({ unitId: key, text: 'B!' }, 'accepted');
    closeDesktopSession(sessionId);
    const opened = openDesktopSession(dir, [dir]);
    expect(callDesktopSession(opened.sessionId, 'units.get', { id: unit.id })).toMatchObject({
      text: 'B!',
    });
  } finally {
    resetDesktopSessions();
    rmSync(dir, { recursive: true, force: true });
  }
});
