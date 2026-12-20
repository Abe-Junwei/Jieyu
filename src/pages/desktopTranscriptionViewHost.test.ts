import { expect, it } from 'vitest';
import { createDesktopClient } from '../db/desktop/client';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import {
  createTranscriptionViewHost,
  type TranscriptionViewContext,
} from './desktopTranscriptionViewHost';
function fixture(beforeInspect?: () => Promise<void>, loseRetryReply = false) {
  let context: TranscriptionViewContext = {
    key: 's/m',
    revision: 1,
    locale: 'en-US',
    scope: { kind: 'units', manuscriptId: 'm', unitIds: ['u'] },
  };
  let skipped = false,
    loseReply = false;
  let affected = ['u'];
  let previewFailure: string | null = null;
  let onLost = () => {};
  const speakerWrites: unknown[] = [];
  const receipts = new Map<string, { payload: string; result: unknown }>();
  let beforePreview = async () => {};
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: async () => ({ url: '' }),
    desktopCall: async (_session, method, raw) => {
      const input = raw as Record<string, unknown>;
      if (method === 'units.previewViewEdit') {
        if (previewFailure) throw new Error(previewFailure);
        await beforePreview();
        return { viewScope: input.scope, expectedAffectedUnitIds: affected, viewBasis: 'basis' };
      }
      if (method === 'units.inspectEdit') {
        await beforeInspect?.();
        const receipt = receipts.get(input.operationId as string);
        return receipt
          ? {
              status: receipt.payload === JSON.stringify(input.payload) ? 'committed' : 'conflict',
              result: receipt.result,
            }
          : { status: 'not-submitted' };
      }
      if (method.startsWith('speakers.')) {
        speakerWrites.push(raw);
        if (loseReply) {
          loseReply = false;
          onLost();
          throw new Error('write not delivered');
        }
        if (loseRetryReply) {
          const { operationId, ...payload } = input;
          receipts.set(operationId as string, {
            payload: JSON.stringify(payload),
            result: [{ id: 'u', speakerId: null }],
          });
          throw new Error('lost reply');
        }
      }
      if (method === 'units.setSkipProcessing') {
        const { operationId, ...payload } = input;
        const found = receipts.get(operationId as string);
        if (found) {
          if (found.payload !== JSON.stringify(payload)) throw new Error('operation id conflict');
          return found.result;
        }
        if ((input.viewScope as { kind?: string })?.kind !== 'all' && input.viewBasis !== 'basis')
          throw new Error('missing protection');
        skipped = input.skip as boolean;
        const result = { id: 'u', skipProcessing: skipped };
        receipts.set(operationId as string, { payload: JSON.stringify(payload), result });
        if (loseReply) {
          loseReply = false;
          onLost();
          throw new Error('lost reply');
        }
        return result;
      }
      return [];
    },
  };
  const view = createTranscriptionViewHost(host, () => context);
  return {
    view,
    context: (next: Partial<TranscriptionViewContext>) => {
      context = { ...context, ...next };
    },
    previewError: (message: string) => {
      previewFailure = message;
    },
    client: createDesktopClient(view),
    speakerWrites: () => speakerWrites,
    skipped: () => skipped,
    affects: (ids: string[]) => {
      affected = ids;
    },
    change: () => {
      context = { ...context, revision: 2, scope: { kind: 'all', manuscriptId: 'm' } };
    },
    delay: (callback: () => Promise<void>) => {
      beforePreview = callback;
    },
    lose: (callback = () => {}) => {
      loseReply = true;
      onLost = callback;
    },
  };
}
it('writes a snapshotted segment that is still on screen', async () => {
  const f = fixture();
  f.context({ visibleUnitIds: new Set(['u']) });
  await f.client.setUnitSkipProcessing('s', { unitId: 'u', skip: true });
  expect(f.skipped()).toBe(true);
});

it('rejects an edit that would also change a hidden segment', async () => {
  const f = fixture();
  f.context({ visibleUnitIds: new Set(['u']) });
  f.affects(['u', 'hidden']);
  await expect(f.client.setUnitSkipProcessing('s', { unitId: 'u', skip: true })).rejects.toThrow(
    /hidden segments/,
  );
  expect(f.skipped()).toBe(false);
});

it('prepares a protected edit before the write and preserves the receipted result', async () => {
  const f = fixture();
  await f.client.setUnitSkipProcessing('s', { unitId: 'u', skip: true });
  expect(f.skipped()).toBe(true);
});
it('cancels an edit if the filter changes while its view preview is in flight', async () => {
  const f = fixture();
  let release = () => {};
  let entered = () => {};
  const seen = new Promise<void>((resolve) => {
    entered = resolve;
  });
  f.delay(() => {
    entered();
    return new Promise<void>((resolve) => {
      release = resolve;
    });
  });
  const edit = f.view.desktopCall('s', 'units.setSkipProcessing', {
    unitId: 'u',
    skip: true,
    operationId: 'pending',
  });
  await seen;
  f.change();
  release();
  await expect(edit).rejects.toThrow(/filter changed/i);
  expect(f.skipped()).toBe(false);
});
it('inspects a lost reply with the same frozen view payload even after the filter changes', async () => {
  const f = fixture();
  f.lose(f.change);
  const saved = await f.client.setUnitSkipProcessing('s', { unitId: 'u', skip: true });
  f.change();
  expect(saved).toMatchObject({ skipProcessing: true });
  expect(f.skipped()).toBe(true);
});
it('blocks creating segments and points while filtered', async () => {
  const f = fixture();
  await expect(f.view.desktopCall('s', 'units.create', { layerId: 'l' })).rejects.toThrow(
    /Show all speakers/,
  );
  await expect(f.view.desktopCall('s', 'points.move', { id: 'p' })).rejects.toThrow(
    /Show all speakers/,
  );
});

it('rechecks cached guards on retry when affected units were not in the rendered view', async () => {
  const f = fixture();
  f.context({ visibleUnitIds: new Set() });
  const edit = () =>
    f.view.desktopCall('s', 'units.setSkipProcessing', {
      unitId: 'u',
      skip: true,
      operationId: 'hidden-retry',
    });
  await expect(edit()).rejects.toThrow(/hidden segments/);
  await expect(edit()).rejects.toThrow(/hidden segments/);
  expect(f.skipped()).toBe(false);
});
it('localizes protection failures returned by the preparation endpoint', async () => {
  const f = fixture();
  f.previewError('view excludes hidden unit');
  await expect(f.client.setUnitSkipProcessing('s', { unitId: 'u', skip: true })).rejects.toThrow(
    /hidden segments/,
  );
  expect(f.skipped()).toBe(false);
});
it('replays the original write after a lost response even if the current view disappears', async () => {
  const f = fixture();
  f.lose(() => f.context({ scope: null, key: '', revision: 3 }));
  const payload = { unitId: 'u', skip: true, operationId: 'lost-replay' };
  await expect(f.view.desktopCall('s', 'units.setSkipProcessing', payload)).rejects.toThrow(
    'lost reply',
  );
  await expect(f.view.desktopCall('s', 'units.setSkipProcessing', payload)).resolves.toMatchObject({
    skipProcessing: true,
  });
  await expect(
    f.view.desktopCall('s', 'units.setSkipProcessing', { ...payload, skip: false }),
  ).rejects.toThrow('operation id conflict');
});

it('refreshes the view binding after a confirmed not-submitted retry', async () => {
  const f = fixture();
  let release = () => {};
  let entered = () => {};
  const seen = new Promise<void>((resolve) => {
    entered = resolve;
  });
  f.delay(() => {
    entered();
    return new Promise<void>((resolve) => {
      release = resolve;
    });
  });
  const payload = { unitId: 'u', skip: true, operationId: 'probe-retry' };
  const edit = f.view.desktopCall('s', 'units.setSkipProcessing', payload);
  await seen;
  f.change();
  release();
  await expect(edit).rejects.toThrow(/filter changed/i);
  const { operationId, ...body } = payload;
  await expect(
    f.view.desktopCall('s', 'units.inspectEdit', { operationId, kind: 'skip', payload: body }),
  ).resolves.toMatchObject({ status: 'not-submitted' });
  await expect(f.view.desktopCall('s', 'units.setSkipProcessing', payload)).resolves.toMatchObject({
    skipProcessing: true,
  });
  expect(f.skipped()).toBe(true);
});

it('does not automatically resubmit a cancelled preparation under the new filter', async () => {
  const f = fixture();
  let release = () => {};
  let entered = () => {};
  const seen = new Promise<void>((resolve) => {
    entered = resolve;
  });
  f.delay(() => {
    entered();
    return new Promise<void>((resolve) => {
      release = resolve;
    });
  });
  const edit = f.client.setUnitSkipProcessing('s', { unitId: 'u', skip: true });
  await seen;
  f.change();
  release();
  await expect(edit).rejects.toThrow(/filter changed/i);
  expect(f.skipped()).toBe(false);
});

for (const failure of ['preview', 'write'] as const) {
  it.each(['assign', 'clear', 'createAndAssign'] as const)(
    `keeps speakers.%s in the original filter after a lost ${failure}`,
    async (method) => {
      const f = fixture();
      f.context({ visibleUnitIds: new Set(['u']) });
      if (failure === 'preview') {
        f.affects(['u', 'hidden']);
        f.delay(async () => {
          f.change();
          throw new Error('lost preview');
        });
      } else f.lose(f.change);
      const edit = { unitIds: ['u'], assignmentBasis: 'original' };
      const result =
        method === 'assign'
          ? f.client.assignSpeaker('s', { ...edit, speakerId: 'ada' })
          : method === 'clear'
            ? f.client.clearSpeaker('s', edit)
            : f.client.createAndAssignSpeaker('s', { ...edit, name: 'Ada' });
      await expect(result).rejects.toThrow(/filter changed/i);
      expect(f.speakerWrites()).toEqual(
        failure === 'preview'
          ? []
          : [
              expect.objectContaining({
                viewScope: { kind: 'units', manuscriptId: 'm', unitIds: ['u'] },
              }),
            ],
      );
    },
  );
}

it.each([
  ['view targets do not belong to manuscript', /speaker assignment is stale/],
  ['view edit basis is stale', /speaker assignment is stale/],
  ['view excludes hidden unit', /hidden segments/],
] as const)(
  'distinguishes changed speaker targets from hidden descendants: %s',
  async (message, expected) => {
    const f = fixture();
    f.previewError(message);
    await expect(
      f.client.clearSpeaker('s', { unitIds: ['u'], assignmentBasis: 'original' }),
    ).rejects.toThrow(expected);
    expect(f.speakerWrites()).toEqual([]);
  },
);

it('keeps a late negative speaker receipt bound after 128 newer edits complete', async () => {
  const f = fixture(async () => {
    if (f.skipped()) return;
    for (let i = 0; i < 128; i++) {
      await f.client.setUnitSkipProcessing('s', { unitId: 'u', skip: true });
    }
    f.change();
  });
  f.lose();
  await expect(
    f.client.clearSpeaker('s', { unitIds: ['u'], assignmentBasis: 'original' }),
  ).rejects.toThrow(/filter changed/i);
  expect(f.speakerWrites()).toHaveLength(1);
});

it('inspects the original scoped payload after a queued retry loses its reply', async () => {
  let queued: Promise<unknown[]> | undefined;
  const f = fixture(async () => {
    queued ??= Promise.all(
      Array.from({ length: 128 }, () =>
        f.client.setUnitSkipProcessing('s', { unitId: 'q', skip: true }),
      ),
    );
  }, true);
  f.lose();
  await expect(
    f.client.clearSpeaker('s', { unitIds: ['u'], assignmentBasis: 'original' }),
  ).resolves.toEqual([{ id: 'u', speakerId: null }]);
  await queued;
  expect(f.speakerWrites()).toHaveLength(2);
  expect(f.speakerWrites()[0]).toEqual(f.speakerWrites()[1]);
});
