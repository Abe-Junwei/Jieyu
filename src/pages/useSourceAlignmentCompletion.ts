import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type {
  SourceAlignmentBackupResult,
  SourceAlignmentPreview,
} from '../db/desktop/manuscriptSourceAlignment';
import { errorMentions } from './desktopSourceAlignment';

export type SourceAlignmentCompletionPhase =
  | { kind: 'closed' }
  | { kind: 'loading' }
  | {
      kind: 'confirm';
      preview: SourceAlignmentPreview;
      excludedUntimedIds: string[];
      staleNotice: boolean;
      errorMessage: string | null;
    }
  | {
      kind: 'backing-up';
      preview: SourceAlignmentPreview;
      excludedUntimedIds: string[];
    }
  | {
      kind: 'backup-failed';
      preview: SourceAlignmentPreview;
      excludedUntimedIds: string[];
      operationId: string;
      attemptId: string;
      failureDigest: string;
      message: string;
      submitting: boolean;
    };

export interface SourceAlignmentCompletionInput {
  sessionId: string | null;
  manuscriptId: string | null;
  alignmentId: string | null;
  revision: number | null;
  offsetMs: number;
  host: DesktopReadHost | null;
  refresh: () => Promise<unknown>;
  onCompleted: (
    backupState: 'verified' | 'waived' | 'not-required',
    options?: { rotationIncomplete?: boolean },
  ) => void;
}

export function useSourceAlignmentCompletion(input: SourceAlignmentCompletionInput) {
  const { sessionId, manuscriptId, alignmentId, revision, offsetMs, host, refresh, onCompleted } =
    input;
  const call = host?.desktopCall;
  const client = useMemo(() => (call ? createDesktopClient({ desktopCall: call }) : null), [call]);
  const [phase, setPhase] = useState<SourceAlignmentCompletionPhase>({ kind: 'closed' });
  const operationIdRef = useRef<string | null>(null);
  const requestSeqRef = useRef(0);
  const cancelledRef = useRef(false);

  // Reset confirmation dialog whenever the alignment target or offset changes.
  useEffect(() => {
    setPhase({ kind: 'closed' });
    operationIdRef.current = null;
  }, [sessionId, manuscriptId, alignmentId, revision, offsetMs]);

  const targetAssetId =
    phase.kind === 'closed' || phase.kind === 'loading' ? null : phase.preview.targetAssetId;
  const [targetAudio, setTargetAudio] = useState<{ assetId: string; name: string } | null>(null);
  useEffect(() => {
    if (!client || !sessionId || !targetAssetId) return;
    let live = true;
    // Display-only lookup: a missing name never blocks confirmation.
    void client
      .getProjectAsset(sessionId, targetAssetId)
      .then((snapshot) => {
        const name = snapshot?.asset.display_name;
        if (!live || !name) return;
        setTargetAudio((prev) =>
          prev?.assetId === targetAssetId && prev.name === name
            ? prev
            : { assetId: targetAssetId, name },
        );
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [client, sessionId, targetAssetId]);
  const targetAudioName = targetAudio?.assetId === targetAssetId ? targetAudio.name : undefined;

  const loadPreview = useCallback(
    async (excludedUntimedIds: string[], staleNotice = false) => {
      if (!client || !sessionId || !manuscriptId || !alignmentId || revision === null) return;
      const seq = ++requestSeqRef.current;
      setPhase((current) => (current.kind === 'closed' ? { kind: 'loading' } : current));
      try {
        const preview = await client.previewSourceAlignmentCompletion(sessionId, {
          manuscriptId,
          alignmentId,
          expectedRevision: revision,
          ...(excludedUntimedIds.length > 0 ? { excludedUntimedIds } : {}),
        });
        if (requestSeqRef.current !== seq) return;
        operationIdRef.current = crypto.randomUUID();
        setPhase({
          kind: 'confirm',
          preview,
          excludedUntimedIds,
          staleNotice,
          errorMessage: null,
        });
      } catch (error) {
        if (requestSeqRef.current !== seq) return;
        setPhase({ kind: 'closed' });
        throw error;
      }
    },
    [client, sessionId, manuscriptId, alignmentId, revision],
  );

  const openConfirm = async () => {
    await loadPreview([], false);
  };

  const close = useCallback(() => {
    requestSeqRef.current += 1;
    operationIdRef.current = null;
    setPhase({ kind: 'closed' });
  }, []);

  const toggleUntimedExclude = (unitId: string) => {
    if (phase.kind !== 'confirm') return;
    const next = phase.excludedUntimedIds.includes(unitId)
      ? phase.excludedUntimedIds.filter((id) => id !== unitId)
      : [...phase.excludedUntimedIds, unitId];
    void loadPreview(next, false).catch(() => undefined);
  };

  const submitCompletion = useCallback(
    async (
      preview: SourceAlignmentPreview,
      excludedUntimedIds: string[],
      waiver?: { operationId: string; attemptId: string; failureDigest: string },
    ) => {
      if (!client || !sessionId || !manuscriptId || !alignmentId || revision === null) return;
      const operationId = waiver?.operationId ?? operationIdRef.current ?? crypto.randomUUID();
      operationIdRef.current = operationId;

      if (preview.backupRequired) {
        setPhase(
          waiver
            ? {
                kind: 'backup-failed',
                preview,
                excludedUntimedIds,
                operationId,
                attemptId: waiver.attemptId,
                failureDigest: waiver.failureDigest,
                message: phase.kind === 'backup-failed' ? phase.message : '',
                submitting: true,
              }
            : { kind: 'backing-up', preview, excludedUntimedIds },
        );
      }

      cancelledRef.current = false;
      try {
        if (host?.completeSourceAlignmentWithBackup) {
          const outcome = await host.completeSourceAlignmentWithBackup(sessionId, {
            operationId,
            manuscriptId,
            alignmentId,
            expectedRevision: revision,
            confirmedDigest: preview.previewDigest,
            ...(excludedUntimedIds.length > 0 ? { excludedUntimedIds } : {}),
            ...(waiver
              ? { waiver: { attemptId: waiver.attemptId, failureDigest: waiver.failureDigest } }
              : {}),
          });
          if (outcome.status === 'backup-failed') {
            if (cancelledRef.current) {
              cancelledRef.current = false;
              setPhase({
                kind: 'confirm',
                preview,
                excludedUntimedIds,
                staleNotice: false,
                errorMessage: null,
              });
              return;
            }
            setPhase({
              kind: 'backup-failed',
              preview,
              excludedUntimedIds,
              operationId: outcome.operationId,
              attemptId: outcome.attemptId,
              failureDigest: outcome.failureDigest,
              message: outcome.message,
              submitting: false,
            });
            return;
          }
          const result = outcome.result as { backup?: SourceAlignmentBackupResult };
          operationIdRef.current = null;
          setPhase({ kind: 'closed' });
          await refresh();
          if (outcome.rotationIncomplete) {
            onCompleted(result.backup?.state ?? 'not-required', { rotationIncomplete: true });
          } else {
            onCompleted(result.backup?.state ?? 'not-required');
          }
          return;
        }

        // Fallback when running without Electron backup host (non-destructive or test harness).
        const result = await client.completeSourceAlignment(
          sessionId,
          {
            manuscriptId,
            alignmentId,
            expectedRevision: revision,
            confirmedDigest: preview.previewDigest,
            ...(excludedUntimedIds.length > 0 ? { excludedUntimedIds } : {}),
            backup: { state: 'not-required' },
          },
          operationId,
        );
        operationIdRef.current = null;
        setPhase({ kind: 'closed' });
        await refresh();
        onCompleted(result.backup?.state ?? 'not-required');
      } catch (error) {
        if (errorMentions(error, 'digest') || errorMentions(error, 'stale')) {
          await loadPreview(excludedUntimedIds, true).catch(() => setPhase({ kind: 'closed' }));
          return;
        }
        setPhase({
          kind: 'confirm',
          preview,
          excludedUntimedIds,
          staleNotice: false,
          errorMessage: error instanceof Error ? error.message : String(error),
        });
      }
    },
    [
      client,
      host,
      sessionId,
      manuscriptId,
      alignmentId,
      revision,
      phase,
      refresh,
      onCompleted,
      loadPreview,
    ],
  );

  const confirmComplete = () => {
    if (phase.kind !== 'confirm') return;
    void submitCompletion(phase.preview, phase.excludedUntimedIds);
  };

  const cancelBackup = () => {
    const operationId = operationIdRef.current;
    if (phase.kind !== 'backing-up' || !sessionId || !operationId) return;
    cancelledRef.current = true;
    void host?.cancelSourceAlignmentCompletion?.(sessionId, operationId);
  };

  const retryBackup = () => {
    if (phase.kind !== 'backup-failed' || phase.submitting) return;
    operationIdRef.current = null;
    cancelledRef.current = false;
    void submitCompletion(phase.preview, phase.excludedUntimedIds);
  };

  const confirmWaiveAndComplete = () => {
    if (phase.kind !== 'backup-failed' || phase.submitting) return;
    void submitCompletion(phase.preview, phase.excludedUntimedIds, {
      operationId: phase.operationId,
      attemptId: phase.attemptId,
      failureDigest: phase.failureDigest,
    });
  };

  return {
    phase,
    targetAudioName,
    openConfirm,
    close,
    toggleUntimedExclude,
    confirmComplete,
    cancelBackup,
    retryBackup,
    confirmWaiveAndComplete,
  };
}
