import {
  acquireProjectWriteBarrier,
  waitForProjectWriteBarrier,
} from '../db/desktop/sourceAlignmentBackup';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { callDesktopSession } from '../db/desktop/desktopCall';
import {
  openDesktopSession,
  resetDesktopSessions,
  closeDesktopSession,
} from '../db/desktop/projectSession';
import { callDesktopFixture } from '../test/desktopLayerFixture';
import { createTranscriptionViewHost } from './desktopTranscriptionViewHost';
import type { UnitTextBasis } from '../app/desktopProjectReadPageAccess';

it.each([
  'external',
  'held',
  'barrier',
  'discard',
  'unscoped',
  'filtered',
  'filtered-barrier',
  'aba',
])(
  'stages during a withheld reply without adopting unrelated revisions (%s)',
  async (mode) => {
    const external = mode === 'external';
    let lift: (() => void) | undefined;
    let queued = false;

    const dir = mkdtempSync(join(tmpdir(), 'jieyu-pending-receipt-'));
    let release!: () => void;
    const reply = new Promise<void>((r) => {
      release = r;
    });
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
      const key = { unitId: unit.id, textLayerId: layer.id };
      const old = call('units.prepareTextEdit', key) as UnitTextBasis;
      if (mode.endsWith('barrier')) lift = await acquireProjectWriteBarrier(sessionId);
      let written = false;
      const host = createTranscriptionViewHost(
        {
          projectReadEnabled: true,
          chooseDesktopFolder: async () => ({ cancelled: true }),
          desktopMediaUrl: async () => ({ url: '' }),
          desktopCall: async (_s, m, a) => {
            if (m === 'units.putTextDraft') queued = true;
            await waitForProjectWriteBarrier(sessionId, m);
            const result = call(m, a);
            if (m === 'units.updateText') {
              written = true;
              await reply;
            }
            return result;
          },
        },
        () => ({
          key: 'session',
          revision: 1,
          locale: 'en-US',
          scope:
            mode === 'discard' || mode === 'unscoped'
              ? null
              : mode.startsWith('filtered')
                ? { kind: 'units', manuscriptId: manuscript.id, unitIds: [unit.id] }
                : { kind: 'all', manuscriptId: manuscript.id },
        }),
      );
      const pending = host.desktopCall(sessionId, 'units.updateText', {
        ...key,
        text: 'B',
        draftBasis: old,
        operationId: 'owned',
      });
      if (!lift) await vi.waitFor(() => expect(written).toBe(true));
      if (mode === 'unscoped')
        await expect(
          host.desktopCall(sessionId, 'units.inspectEdit', {
            kind: 'viewText',
            operationId: 'owned',
            payload: { ...key, text: 'B', draftBasis: old },
          }),
        ).resolves.toMatchObject({ status: 'committed' });
      const latest = mode === 'aba' ? 'A' : 'C';
      if (external)
        call('units.updateText', {
          ...key,
          text: 'other',
          draftBasis: call('units.prepareTextEdit', key),
          operationId: 'other',
        });
      const put = host.desktopCall(sessionId, 'units.putTextDraft', {
        ...key,
        ...old,
        rawInput: latest,
      });
      if (lift) {
        await vi.waitFor(() => expect(queued).toBe(true));
        lift();
        lift = undefined;
      }
      const discard =
        mode === 'discard' ? host.desktopCall(sessionId, 'units.discardTextDraft', key) : undefined;
      if (external) await expect(put).rejects.toThrow();
      else await expect(put).resolves.toMatchObject({ baseBody: 'B', rawInput: latest });
      release();
      await pending;
      await discard;
      closeDesktopSession(sessionId);
      const reopened = openDesktopSession(dir, [dir]);
      const draft = callDesktopSession(reopened.sessionId, 'units.readTextDraft', key);
      if (external || discard) expect(draft).toBeNull();
      else expect(draft).toMatchObject({ rawInput: latest, baseBody: 'B', matchesCurrent: true });
    } finally {
      lift?.();
      release();
      resetDesktopSessions();
      rmSync(dir, { recursive: true, force: true });
    }
  },
  3000,
);

it('orders drafts by session, layer and unit independently of a stalled edit or another draft', async () => {
  let release!: () => void;
  const held = new Promise<void>((r) => {
    release = r;
  });
  let started = false;
  const written: string[] = [];
  const host = createTranscriptionViewHost(
    {
      projectReadEnabled: true,
      chooseDesktopFolder: async () => ({ cancelled: true }),
      desktopMediaUrl: async () => ({ url: '' }),
      desktopCall: async (_s, m, raw) => {
        const v = raw as { rawInput: string };
        if (v.rawInput === 'first') started = true;
        if (m === 'units.updateText' || v.rawInput === 'first') await held;
        if (v.rawInput) written.push(v.rawInput);
      },
    },
    () => ({
      key: 'session',
      revision: 1,
      locale: 'en-US',
      scope: { kind: 'all', manuscriptId: 'm' },
    }),
  );
  const write = (textLayerId: string, rawInput: string) =>
    host.desktopCall('s', 'units.putTextDraft', { unitId: 'u', textLayerId, rawInput });
  const pending = host.desktopCall('s', 'units.updateText', {
    unitId: 'u',
    textLayerId: 'l',
    operationId: 'id',
    text: 'a',
  });
  const other = host.desktopCall('s', 'units.setSkipProcessing', { unitId: 'v', skip: true });
  const first = write('l', 'first');
  await vi.waitFor(() => expect(started).toBe(true));
  const last = write('l', 'last');
  await write('other', 'independent');
  expect(written).toEqual(['independent']);
  release();
  await Promise.all([pending, other, first, last]);
  expect(written).toEqual(['independent', 'first', 'last']);
});

it('does not queue a new slot behind another layer’s stalled draft', async () => {
  let release!: () => void;
  const stalled = new Promise<void>((r) => {
    release = r;
  });
  const rows: string[] = [];
  const host = createTranscriptionViewHost(
    {
      projectReadEnabled: true,
      chooseDesktopFolder: async () => ({ cancelled: true }),
      desktopMediaUrl: async () => ({ url: '' }),
      desktopCall: async (_s, m, args) => {
        const { rawInput } = args as { rawInput: string };
        if (rawInput === 'slow') await stalled;
        if (m === 'units.putTextDraft') rows.push(rawInput);
      },
    },
    () => ({ key: 's', revision: 1, locale: 'en-US', scope: null }),
  );
  const slow = host.desktopCall('s', 'units.putTextDraft', {
    unitId: 'u',
    textLayerId: 'l1',
    rawInput: 'slow',
  });
  const key = { unitId: 'u', textLayerId: 'l2' };
  const save = host.desktopCall('s', 'units.updateText', { ...key, operationId: 'b', text: 'b' });
  await host.desktopCall('s', 'units.putTextDraft', { ...key, rawInput: 'fast' });
  expect(rows).toEqual(['fast']);
  release();
  await Promise.all([slow, save]);
  expect(rows).toEqual(['fast', 'slow']);
});

it('coalesces unsent input only within one view, slot and basis', async () => {
  let release!: () => void;
  const stalled = new Promise<void>((r) => {
    release = r;
  });
  const written: string[] = [];
  const host = createTranscriptionViewHost(
    {
      projectReadEnabled: true,
      chooseDesktopFolder: async () => ({ cancelled: true }),
      desktopMediaUrl: async () => ({ url: '' }),
      desktopCall: async (_s, _m, args) => {
        const { rawInput } = args as { rawInput: string };
        written.push(rawInput);
        if (rawInput === 'first') await stalled;
      },
    },
    () => ({ key: 's', revision: 1, locale: 'en-US', scope: null }),
  );
  const write = (rawInput: string, baseBody = 'initial') =>
    host.desktopCall('s', 'units.putTextDraft', {
      unitId: 'u',
      textLayerId: 'l1',
      baseBody,
      rawInput,
    });
  const first = write('first');
  await vi.waitFor(() => expect(written).toEqual(['first']));
  const rest = [write('pre'), write('confirmed'), write('next', 'different')];
  release();
  await Promise.all([first, ...rest]);
  expect(written).toEqual(['first', 'confirmed', 'next']);
});
