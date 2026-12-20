/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { featureFlags } from '../ai/config/featureFlags';
import { ToastProvider } from '../contexts/ToastContext';
import { useDesktopTranscriptionSpeakerController } from './useDesktopTranscriptionSpeakerController';
import type { AssignmentChange } from '../desktop/speakerAssignmentBasis';

const saved = {
  desktopInterlocutorsEnabled: featureFlags.desktopInterlocutorsEnabled,
  desktopTranscriptionBatchEditingEnabled: featureFlags.desktopTranscriptionBatchEditingEnabled,
};
beforeEach(() => {
  Object.assign(featureFlags, {
    desktopInterlocutorsEnabled: true,
    desktopTranscriptionBatchEditingEnabled: true,
  });
});
afterEach(() => {
  cleanup();
  Object.assign(featureFlags, saved);
});
type Args = Record<string, unknown>;
function setup(
  options: {
    batch?: boolean;
    recipient?: boolean;
    call?: (method: string, args: Args) => Promise<unknown>;
  } = {},
) {
  const writes: Args[] = [];
  const resume = vi.fn(),
    dismiss = vi.fn();
  const ids = options.batch ? ['a', 'b', 'c'] : ['a'];
  const selectUnit = vi.fn(),
    selectUnits = vi.fn(),
    refresh = vi.fn(async () => undefined);
  const resolved = new Set<string>();
  const desktopCall = async (_session: string, method: string, input: unknown) => {
    const args = input as Args;
    if (method === 'speakers.assign') writes.push(args);
    if (options.call) return options.call(method, args);
    if (method === 'units.inspectEdit') return { status: 'not-submitted' };
    if (!args.confirm) throw Error('speaker recipient conflict');
    for (const id of args.unitIds as string[]) resolved.add(id);
    return {};
  };
  function Harness({ version }: { version: string }) {
    const controller = useDesktopTranscriptionSpeakerController({
      locale: 'zh-CN',
      sessionId: 'session',
      manuscriptId: 'm',
      desktopCall,
      selectUnit,
      selectUnits,
      refresh,
      speakers: (version === 'empty' ? [] : ['Ada', 'Beth', 'Cindy']).map((id, index) => ({
        id,
        name: version === 'restricted' ? 'P00' + (index + 1) : id,
        updatedAt: 's',
        profileRevision: 1,
        revisions: {},
      })),
      selectedUnitIds: ids,
      layers: [
        {
          id: 'texts',
          units: ids.map((id, index) => ({
            id,
            speakerId: options.recipient ? 'Ada' : 'Beth',
            updatedAt: version,
            startMs: index * 1000,
            endMs: index * 1000 + 800,
            recipientIds:
              resolved.has(id) || options.recipient || id === 'b' ? ['Cindy'] : ['Ada', 'Cindy'],
          })),
        },
      ],
    });
    const change: AssignmentChange = options.recipient
      ? { recipientIds: ['Ada'], audience: null, recipientAction: 'add' }
      : { speakerId: 'Ada' };
    return (
      <>
        {controller.dialog}
        {controller.conflictPanel}
        <button
          type="button"
          onClick={() => void controller.recipients('a', ids).apply!(change, resume, dismiss)}
        >
          open
        </button>
      </>
    );
  }
  const tree = (version: string) => (
    <ToastProvider>
      <Harness version={version} />
    </ToastProvider>
  );
  const app = render(tree('one'));
  return {
    writes,
    selectUnit,
    selectUnits,
    refresh,
    resume,
    dismiss,
    resolved,
    update: (version = 'two') => app.rerender(tree(version)),
  };
}
const click = (label: string) => fireEvent.click(screen.getByText(label));
it('keeps the original single-target snapshot on confirmation, preserves other addressees and prevents reentry', async () => {
  const { writes, refresh, update } = setup();
  click('open');
  click('open');
  expect(await screen.findByText('将Ada改为说话人？')).toBeTruthy();
  expect(screen.getByText(/改派后的受话人/).textContent).toContain('Cindy');
  expect(writes).toHaveLength(1);
  update();
  click('确认改派');
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(writes[1]).toMatchObject({
    unitIds: ['a'],
    speakerId: 'Ada',
    confirm: true,
    assignmentBasis: writes[0]!.assignmentBasis,
  });
  expect(writes[1]!.operationId).not.toEqual(writes[0]!.operationId);
});
it('cancels the reverse change without a follow-up assignment', async () => {
  const { writes, refresh } = setup({ recipient: true });
  click('open');
  expect(await screen.findByText('将Ada改为受话人？')).toBeTruthy();
  expect(screen.getByText(/改派后的受话人/).textContent).toContain('Cindy、Ada');
  click('取消');
  expect(writes).toHaveLength(1);
  expect(refresh).not.toHaveBeenCalled();
});
it('navigates only conflicting roots, confirms one and restores the full selection', async () => {
  const { writes, selectUnit, selectUnits, refresh } = setup({ batch: true });
  click('open');
  await screen.findByText('本次未更改任何语段');
  click('定位冲突语段');
  expect(selectUnit).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
  click('下一段');
  expect(selectUnit).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'c', startTime: 2 }));
  expect(writes).toHaveLength(1);
  click('单独改派');
  click('确认改派');
  await screen.findByText('已解决 1 / 2');
  expect(writes[1]).toMatchObject({ unitIds: ['c'], confirm: true });
  expect(refresh).toHaveBeenCalledTimes(1);
  click('返回原选择');
  expect(selectUnits.mock.calls[0]?.[0].map((row: { id: string }) => row.id)).toEqual([
    'a',
    'b',
    'c',
  ]);
  expect(writes).toHaveLength(2);
});
it('inspects the original operation without resending after a lost reply', async () => {
  const inspections: Args[] = [];
  const { writes, refresh } = setup({
    call: async (method, args) => {
      if (method === 'units.inspectEdit') {
        inspections.push(args);
        if (inspections.length === 2) return { status: 'committed', result: null };
      }
      throw Error('offline');
    },
  });
  click('open');
  await screen.findByText('查询保存结果');
  click('查询保存结果');
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(writes).toHaveLength(1);
  expect(inspections[1]).toEqual(inspections[0]);
  expect(inspections[1]?.operationId).toBe(writes[0]?.operationId);
});

it('only retries after a negative receipt and retains the original assignment basis and ID', async () => {
  let inspected = 0;
  const { writes, update, refresh } = setup({
    call: async (method) => {
      if (method === 'units.inspectEdit') {
        if (++inspected === 1) throw Error('offline');
        return { status: 'not-submitted' };
      }
      if (inspected === 0) throw Error('lost');
      return {};
    },
  });
  click('open');
  await screen.findByText('查询保存结果');
  update();
  click('查询保存结果');
  await screen.findByText('重试');
  expect(writes).toHaveLength(1);
  click('重试');
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(writes).toHaveLength(2);
  expect(writes[1]).toEqual(writes[0]);
});

it('retries only refresh after a committed assignment', async () => {
  const { writes, refresh } = setup({ call: async () => ({}) });
  refresh.mockRejectedValueOnce(Error('offline'));
  click('open');
  await screen.findByText('重试');
  click('重试');
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
  expect(writes).toHaveLength(1);
});

it('recomputes progress after delivery and history changes and restores the picker only on return', async () => {
  const { resume, dismiss, resolved, update, writes } = setup({ batch: true });
  click('open');
  await screen.findByText('定位冲突语段');
  click('定位冲突语段');
  expect(dismiss).toHaveBeenCalledTimes(1);
  expect(resume).not.toHaveBeenCalled();
  fireEvent.contextMenu(screen.getByText('第 3 段'));
  click('确认改派');
  await screen.findByText('已解决 1 / 2');
  click('上一段');
  expect(screen.getByText('下一段').closest('button')?.disabled).toBe(true);
  resolved.clear();
  update();
  expect(screen.getByText('已解决 0 / 2')).toBeTruthy();
  expect(screen.getByText('下一段').closest('button')?.disabled).toBe(false);
  click('返回原选择');
  expect(resume).toHaveBeenCalledTimes(1);
  expect(writes).toHaveLength(2);
});

it.each(['speaker assignment is stale', 'speaker is missing', 'unit is missing'])(
  'dismisses the stale picker and reloads instead of retrying %s',
  async (reason) => {
    const { resume, dismiss, refresh, writes } = setup({
      call: async (method) => {
        if (method === 'units.inspectEdit') return { status: 'not-submitted' };
        throw Error(reason);
      },
    });
    click('open');
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(writes).toHaveLength(1);
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(resume).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  },
);
it.each([true, false])(
  'resumes the picker after success only for addressees (recipient=%s)',
  async (recipient) => {
    const { resume, dismiss, refresh } = setup({ recipient });
    click('open');
    await screen.findByText('确认改派');
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(resume).not.toHaveBeenCalled();
    click('确认改派');
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(resume).toHaveBeenCalledTimes(recipient ? 1 : 0);
  },
);
it('restores the addressee picker only once after a failed assignment and a successful retry', async () => {
  let attempts = 0;
  const { resume, dismiss, refresh } = setup({
    recipient: true,
    call: async (method) => {
      if (method === 'units.inspectEdit') return { status: 'not-submitted' };
      if (++attempts <= 2) throw Error('write failed');
      return {};
    },
  });
  click('open');
  await screen.findByText('重试');
  expect(dismiss).toHaveBeenCalledTimes(1);
  expect(resume).not.toHaveBeenCalled();
  click('重试');
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(dismiss).toHaveBeenCalledTimes(1);
  expect(resume).toHaveBeenCalledTimes(1);
});

it.each([false, true])(
  'never reveals names after permissions change in a pending conflict (batch=%s)',
  async (batch) => {
    const { update, writes } = setup({ batch });
    click('open');
    await screen.findByText(batch ? '定位冲突语段' : '确认改派');
    const dialog = () => screen.getByRole('dialog').outerHTML;
    expect(dialog()).toContain('Ada');
    update('restricted');
    expect(dialog()).not.toMatch(/Ada|Beth|Cindy/);
    expect(dialog()).toContain('P001');
    if (!batch) {
      expect(dialog()).toContain('P002');
      expect(dialog()).toContain('P003');
    }
    update('empty');
    expect(dialog()).not.toMatch(/Ada|Beth|Cindy|P00/);
    expect(screen.getByText(batch ? '定位冲突语段' : '确认改派').closest('button')?.disabled).toBe(
      true,
    );
    expect(writes).toHaveLength(1);
  },
);
