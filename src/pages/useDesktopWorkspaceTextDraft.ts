import type { UnitTextBasis } from '../app/desktopProjectReadPageAccess';
import { useEffect, useRef } from 'react';
import { useDesktopTextSaveStatus } from '../hooks/desktop/useDesktopTextSaveStatus';
import { useToast } from '../contexts/ToastContext';
import { useDesktopDraftGuard } from '../desktop/useDesktopDraftGuard';
import { t, type Locale } from '../i18n';
import {
  layerTextStore,
  splitTextKey,
  TEXT_EDIT_VIEW_CHANGED,
} from './desktopTranscriptionTextKey';
import type { useDesktopProjectReadController } from './useDesktopProjectReadController';
import type { DesktopReadHost } from '../desktop/projectReadHost';

export function useDesktopWorkspaceTextDraft(
  read: ReturnType<typeof useDesktopProjectReadController>,
  navigationGate: Parameters<typeof useDesktopDraftGuard>[2],
  paired: boolean,
  locale: Locale,
  host: DesktopReadHost | null,
) {
  const toast = useToast();
  const bases = useRef(new Map<string, UnitTextBasis>());
  useEffect(() => {
    bases.current.clear();
  }, [read.sessionId]);
  const store = layerTextStore(read, !paired, bases.current);
  const textSave = useDesktopTextSaveStatus(store.save);
  const latest = useRef<ReturnType<typeof useDesktopDraftGuard> | null>(null);
  const failedKey = useRef<string | null>(null);
  const retryLabel = t(locale, 'transcription.timeline.save.retry');
  const draft = useDesktopDraftGuard(
    async (draft, operationId) => {
      const outcome = await textSave.save(draft, operationId);
      if (paired) {
        if (outcome === 'failed' || outcome === 'unknown') {
          failedKey.current = draft.unitId;
          const { textLayerId } = splitTextKey(draft.unitId);
          const translation = read.model?.layers.some(
            (layer) => layer.id === textLayerId && layer.contentType === 'translation',
          );
          toast.showSaveState({
            kind: 'error',
            message: t(
              locale,
              outcome === 'failed'
                ? translation
                  ? 'app.desktopTranscription.pairedTranslationSaveFailed'
                  : 'app.desktopTranscription.pairedSaveFailed'
                : 'app.desktopRead.saveTextUnknown',
            ),
            actionLabel: retryLabel,
            onAction: () => {
              const current = latest.current;
              if (current?.draft?.unitId !== draft.unitId) return;
              void current.commit().then((saved) => {
                if (!saved) return;
                failedKey.current = null;
                if (current.prompt) current.stay();
                toast.showSaveState({ kind: 'idle' });
              });
            },
          });
        } else if (outcome === 'refresh-failed') {
          failedKey.current = null;
          toast.showSaveState({
            kind: 'viewStale',
            message: t(locale, 'app.desktopRead.saveTextUnrefreshed'),
            actionLabel: t(locale, 'app.errorBoundary.retry'),
            onAction: () => void read.refresh().then(() => toast.showSaveState({ kind: 'idle' })),
          });
        } else {
          failedKey.current = null;
          toast.showSaveState({ kind: 'idle' });
        }
      }
      return outcome;
    },
    store.store,
    navigationGate,
    paired,
  );
  latest.current = draft;
  useEffect(() => {
    const stopFlush = host?.onTextClose?.((token) => {
      const reportDraft = () =>
        void draft.flushForClose().then((result) => host.reportTextClose?.(result, token));
      if (navigationGate?.current.holding) {
        navigationGate.current.leave(reportDraft, () => host.reportTextClose?.('stay', token));
        return;
      }
      reportDraft();
    });
    const stopDiscard = host?.onDiscardClose?.(() => {
      void draft.discard().then((ok) => host.reportTextClose?.(ok ? 'discarded' : 'unknown'));
    });
    return () => {
      stopFlush?.();
      stopDiscard?.();
    };
  }, [draft, host, navigationGate]);
  useEffect(() => {
    if (failedKey.current === null || draft.draft?.unitId === failedKey.current) return;
    failedKey.current = null;
    toast.showSaveState({ kind: 'idle' });
  }, [draft.draft?.unitId, toast]);
  return {
    draft: {
      ...draft,
      prepare: async (key: string, shownBody: string) => {
        try {
          await draft.prepare(key, shownBody);
        } catch (error) {
          if (error instanceof Error && error.message === TEXT_EDIT_VIEW_CHANGED)
            toast.showSaveState({
              kind: 'viewStale',
              message: t(locale, 'app.desktopTranscription.textEditStale'),
              actionLabel: t(locale, 'app.errorBoundary.retry'),
              onAction: () => void read.refresh().then(() => toast.showSaveState({ kind: 'idle' })),
            });
          else
            toast.showToast(t(locale, 'app.desktopTranscription.textEditPrepareFailed'), 'error');
          throw error;
        }
      },
    },
    textSave,
  };
}
