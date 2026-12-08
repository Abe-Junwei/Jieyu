// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SourceAlignmentPreview } from '../db/desktop/manuscriptSourceAlignment';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { useSourceAlignmentCompletion } from './useSourceAlignmentCompletion';

function makePreview(overrides?: Partial<SourceAlignmentPreview>): SourceAlignmentPreview {
  return {
    manuscriptId: 'ms-1',
    alignmentId: 'al-1',
    revision: 1,
    offsetMs: -600_000,
    durationMs: 10_000,
    originalAssetId: 'orig-1',
    targetAssetId: 'target-1',
    hasTimeDraft: false,
    excludedUntimedIds: [],
    previewDigest: 'digest-v1',
    backupRequired: true,
    untimedUnits: [{ id: 'u3', parentId: null, text: 'note', deletedByParent: false }],
    plan: {
      valid: true,
      coverage: { startMs: 600_000, endMs: 610_000 },
      confirmable: true,
      fits: false,
      mappedUnits: [{ id: 'u1', startMs: 0, endMs: 10_000, review: true }],
      mappedPoints: [],
      deleteUnitIds: ['u2'],
      deletePointIds: [],
      keptUntimedIds: ['u3'],
      contained: 0,
      crossing: 1,
      outside: 1,
      excluded: 0,
      untimed: 1,
      timed: 2,
    },
    ...overrides,
  };
}

function makeHost(
  desktopCall: DesktopReadHost['desktopCall'],
  completeSourceAlignmentWithBackup?: DesktopReadHost['completeSourceAlignmentWithBackup'],
): DesktopReadHost {
  return {
    projectReadEnabled: true,
    chooseDesktopFolder: vi.fn(),
    desktopCall: ((sessionId: string, method: string, args: unknown) =>
      method === 'assets.get'
        ? Promise.resolve({ asset: { display_name: 'new-take.wav' }, links: [] })
        : desktopCall(sessionId, method, args)) as DesktopReadHost['desktopCall'],
    desktopMediaUrl: vi.fn(),
    ...(completeSourceAlignmentWithBackup ? { completeSourceAlignmentWithBackup } : {}),
  };
}

describe('useSourceAlignmentCompletion', () => {
  it('opens preview, toggles untimed exclusion, and completes with verified backup', async () => {
    const preview1 = makePreview();
    const preview2 = makePreview({
      previewDigest: 'digest-v2',
      plan: {
        ...preview1.plan,
        keptUntimedIds: [],
        deleteUnitIds: ['u2', 'u3'],
        excluded: 1,
      },
    });
    const desktopCall = vi.fn().mockResolvedValueOnce(preview1).mockResolvedValueOnce(preview2);
    const completeWithBackup = vi.fn().mockResolvedValue({
      status: 'completed',
      result: {
        backup: {
          state: 'verified',
          operationId: 'op',
          previewDigest: 'digest-v2',
          backupId: 'op',
        },
      },
    });
    const refresh = vi.fn().mockResolvedValue(undefined);
    const onCompleted = vi.fn();

    const host = makeHost(desktopCall, completeWithBackup);
    const { result } = renderHook(() =>
      useSourceAlignmentCompletion({
        sessionId: 'sess-1',
        manuscriptId: 'ms-1',
        alignmentId: 'al-1',
        revision: 1,
        offsetMs: -600_000,
        host,
        refresh,
        onCompleted,
      }),
    );

    await act(async () => {
      await result.current.openConfirm();
    });
    expect(result.current.phase.kind).toBe('confirm');
    if (result.current.phase.kind === 'confirm') {
      expect(result.current.phase.preview.previewDigest).toBe('digest-v1');
    }
    expect(result.current.targetAudioName).toBe('new-take.wav');

    await act(async () => {
      result.current.toggleUntimedExclude('u3');
      await Promise.resolve();
    });
    expect(result.current.phase.kind).toBe('confirm');
    if (result.current.phase.kind === 'confirm') {
      expect(result.current.phase.excludedUntimedIds).toEqual(['u3']);
      expect(result.current.phase.preview.previewDigest).toBe('digest-v2');
    }

    await act(async () => {
      result.current.confirmComplete();
      await Promise.resolve();
    });

    expect(completeWithBackup).toHaveBeenCalledWith(
      'sess-1',
      expect.objectContaining({
        manuscriptId: 'ms-1',
        alignmentId: 'al-1',
        expectedRevision: 1,
        confirmedDigest: 'digest-v2',
        excludedUntimedIds: ['u3'],
      }),
    );
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(onCompleted).toHaveBeenCalledWith('verified');
    expect(result.current.phase.kind).toBe('closed');
  });

  it('transitions to backup-failed on backup error and allows single-use waived retry', async () => {
    const preview = makePreview();
    const desktopCall = vi.fn().mockResolvedValue(preview);
    const completeWithBackup = vi
      .fn()
      .mockResolvedValueOnce({
        status: 'backup-failed',
        operationId: 'op-1',
        attemptId: 'att-1',
        previewDigest: 'digest-v1',
        failureDigest: 'fail-digest-1',
        message: 'ENOSPC: no space left on device',
      })
      .mockResolvedValueOnce({
        status: 'completed',
        result: {
          backup: {
            state: 'waived',
            operationId: 'op-1',
            attemptId: 'att-1',
            failureDigest: 'fail-digest-1',
          },
        },
      });
    const refresh = vi.fn().mockResolvedValue(undefined);
    const onCompleted = vi.fn();

    const host = makeHost(desktopCall, completeWithBackup);
    const { result } = renderHook(() =>
      useSourceAlignmentCompletion({
        sessionId: 'sess-1',
        manuscriptId: 'ms-1',
        alignmentId: 'al-1',
        revision: 1,
        offsetMs: -600_000,
        host,
        refresh,
        onCompleted,
      }),
    );

    await act(async () => {
      await result.current.openConfirm();
    });
    await act(async () => {
      result.current.confirmComplete();
      await Promise.resolve();
    });

    expect(result.current.phase.kind).toBe('backup-failed');
    if (result.current.phase.kind === 'backup-failed') {
      expect(result.current.phase.message).toContain('ENOSPC');
      expect(result.current.phase.attemptId).toBe('att-1');
    }

    await act(async () => {
      result.current.confirmWaiveAndComplete();
      await Promise.resolve();
    });

    expect(completeWithBackup).toHaveBeenLastCalledWith(
      'sess-1',
      expect.objectContaining({
        operationId: 'op-1',
        waiver: { attemptId: 'att-1', failureDigest: 'fail-digest-1' },
      }),
    );
    expect(onCompleted).toHaveBeenCalledWith('waived');
    expect(result.current.phase.kind).toBe('closed');
  });

  it('retries a failed backup with a fresh operation and no waiver', async () => {
    const preview = makePreview();
    const desktopCall = vi.fn().mockResolvedValue(preview);
    const completeWithBackup = vi
      .fn()
      .mockResolvedValueOnce({
        status: 'backup-failed',
        operationId: 'op-1',
        attemptId: 'att-1',
        previewDigest: 'digest-v1',
        failureDigest: 'fail-digest-1',
        message: 'ENOSPC',
      })
      .mockResolvedValueOnce({
        status: 'completed',
        result: { backup: { state: 'verified' } },
      });
    const onCompleted = vi.fn();
    const { result } = renderHook(() =>
      useSourceAlignmentCompletion({
        sessionId: 'sess-1',
        manuscriptId: 'ms-1',
        alignmentId: 'al-1',
        revision: 1,
        offsetMs: -600_000,
        host: makeHost(desktopCall, completeWithBackup),
        refresh: vi.fn().mockResolvedValue(undefined),
        onCompleted,
      }),
    );

    await act(async () => {
      await result.current.openConfirm();
    });
    await act(async () => {
      result.current.confirmComplete();
      await Promise.resolve();
    });
    expect(result.current.phase.kind).toBe('backup-failed');

    await act(async () => {
      result.current.retryBackup();
      await Promise.resolve();
    });

    const retryArgs = completeWithBackup.mock.calls[1]?.[1] as {
      operationId: string;
      waiver?: unknown;
    };
    expect(retryArgs.operationId).not.toBe('op-1');
    expect(retryArgs.waiver).toBeUndefined();
    expect(onCompleted).toHaveBeenCalledWith('verified');
  });

  it('passes the rotation-incomplete warning to onCompleted', async () => {
    const desktopCall = vi.fn().mockResolvedValueOnce(makePreview());
    const completeWithBackup = vi.fn().mockResolvedValue({
      status: 'completed',
      rotationIncomplete: true,
      result: {
        backup: {
          state: 'verified',
          operationId: 'op',
          previewDigest: 'digest-v1',
          backupId: 'op',
        },
      },
    });
    const onCompleted = vi.fn();
    const host = makeHost(desktopCall, completeWithBackup);
    const refresh = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() =>
      useSourceAlignmentCompletion({
        sessionId: 'sess-1',
        manuscriptId: 'ms-1',
        alignmentId: 'al-1',
        revision: 1,
        offsetMs: -600_000,
        host,
        refresh,
        onCompleted,
      }),
    );
    await act(async () => {
      await result.current.openConfirm();
    });
    await act(async () => {
      result.current.confirmComplete();
      await Promise.resolve();
    });
    expect(onCompleted).toHaveBeenCalledWith('verified', { rotationIncomplete: true });
  });

  it('cancels an in-flight backup through the host and returns to confirm without completing', async () => {
    const preview = makePreview();
    const desktopCall = vi.fn().mockResolvedValue(preview);
    let settle!: (value: unknown) => void;
    const completeWithBackup = vi.fn(
      () =>
        new Promise((resolve) => {
          settle = resolve;
        }),
    );
    const cancelCompletion = vi.fn().mockResolvedValue(undefined);
    const refresh = vi.fn().mockResolvedValue(undefined);
    const onCompleted = vi.fn();

    const host: DesktopReadHost = {
      ...makeHost(
        desktopCall,
        completeWithBackup as DesktopReadHost['completeSourceAlignmentWithBackup'],
      ),
      cancelSourceAlignmentCompletion: cancelCompletion,
    };
    const { result } = renderHook(() =>
      useSourceAlignmentCompletion({
        sessionId: 'sess-1',
        manuscriptId: 'ms-1',
        alignmentId: 'al-1',
        revision: 1,
        offsetMs: -600_000,
        host,
        refresh,
        onCompleted,
      }),
    );

    await act(async () => {
      await result.current.openConfirm();
    });
    await act(async () => {
      result.current.confirmComplete();
      await Promise.resolve();
    });
    expect(result.current.phase.kind).toBe('backing-up');
    const operationId = (completeWithBackup.mock.calls[0] as unknown[])[1] as {
      operationId: string;
    };

    act(() => {
      result.current.cancelBackup();
    });
    expect(cancelCompletion).toHaveBeenCalledWith('sess-1', operationId.operationId);

    await act(async () => {
      settle({
        status: 'backup-failed',
        operationId: operationId.operationId,
        attemptId: 'att-1',
        previewDigest: 'digest-v1',
        failureDigest: 'fail-1',
        message: 'source alignment backup aborted',
      });
      await Promise.resolve();
    });
    expect(result.current.phase.kind).toBe('confirm');
    expect(onCompleted).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('refreshes preview with staleNotice when backend rejects stale preview digest', async () => {
    const preview1 = makePreview({ previewDigest: 'digest-old' });
    const preview2 = makePreview({ previewDigest: 'digest-fresh' });
    const desktopCall = vi.fn().mockResolvedValueOnce(preview1).mockResolvedValueOnce(preview2);
    const completeWithBackup = vi
      .fn()
      .mockRejectedValueOnce(new Error('source alignment preview digest mismatch'));
    const refresh = vi.fn().mockResolvedValue(undefined);
    const onCompleted = vi.fn();

    const host = makeHost(desktopCall, completeWithBackup);
    const { result } = renderHook(() =>
      useSourceAlignmentCompletion({
        sessionId: 'sess-1',
        manuscriptId: 'ms-1',
        alignmentId: 'al-1',
        revision: 1,
        offsetMs: -600_000,
        host,
        refresh,
        onCompleted,
      }),
    );

    await act(async () => {
      await result.current.openConfirm();
    });
    await act(async () => {
      result.current.confirmComplete();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.phase.kind).toBe('confirm');
    if (result.current.phase.kind === 'confirm') {
      expect(result.current.phase.staleNotice).toBe(true);
      expect(result.current.phase.preview.previewDigest).toBe('digest-fresh');
    }
    expect(onCompleted).not.toHaveBeenCalled();
  });
});
