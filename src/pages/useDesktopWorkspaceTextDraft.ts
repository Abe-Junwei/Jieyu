import type { UnitTextBasis } from '../app/desktopProjectReadPageAccess';
import { useEffect, useRef } from 'react';
import { useDesktopTextSaveStatus } from '../hooks/desktop/useDesktopTextSaveStatus';
import { useToast } from '../contexts/ToastContext';
import { useDraftSelector } from '../desktop/useDesktopDraftChannel';
import { useDesktopDraftGuard } from '../desktop/useDesktopDraftGuard';
import { t, type Locale } from '../i18n';
import { layerTextStore, splitTextKey, textKey } from './desktopTranscriptionTextKey';
import type { useDesktopProjectReadController } from './useDesktopProjectReadController';
import type { DesktopReadHost } from '../desktop/projectReadHost';

export function useDesktopWorkspaceTextDraft(
  read: ReturnType<typeof useDesktopProjectReadController>,
  navigationGate: Parameters<typeof useDesktopDraftGuard>[2],
  paired: boolean,
  locale: Locale,
  host: DesktopReadHost | null,
  local: boolean,
) {
  const toast = useToast();
  const opening = useRef(0);
  const bases = useRef(new Map<string, UnitTextBasis>());
  useEffect(() => {
    bases.current.clear();
    opening.current++;
  }, [read.sessionId, read.model?.manuscriptId]);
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
            persist: outcome !== 'failed',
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
    local,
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
  async function openBody(
    layerId: string,
    unitId: string,
    displayedBody: string,
    current?: () => boolean,
  ) {
    const request = ++opening.current;
    const key = textKey(layerId, unitId);
    try {
      const active = () => request === opening.current && (!current || current());
      await store.store.prepare?.(key, displayedBody, current ? active : undefined);
      if (!active()) return false;
      const row = await read.readTextDraft(unitId, layerId);
      if (request !== opening.current || (current && !current())) return false;
      draft.syncSaved(key, displayedBody);
      if (row) draft.restore({ ...row, unitId: key }, displayedBody);
      toast.dismissToast('prepare-editor');
      return true;
    } catch (error) {
      if (request !== opening.current || (current && !current())) return false;
      const changed = error instanceof Error && error.message === 'displayed text changed';
      toast.showToast(
        t(
          locale,
          changed
            ? 'app.desktopTranscription.displayedTextChanged'
            : 'app.desktopTranscription.prepareTextFailed',
        ),
        'error',
        undefined,
        'prepare-editor',
      );
      await read
        .refresh()
        .catch(() =>
          toast.showToast(t(locale, 'app.desktopTranscription.commandRefreshFailed'), 'error', 0),
        );
      return false;
    }
  }
  // A prior failure only belongs to the exact text that was submitted.
  const outcome = useDraftSelector(draft.source, () => textSave.outcome(draft.draft));
  return { draft, outcome, openBody };
}

/** Selection previews are disposable. A split or undo can replace the ID before IPC returns. */
export function useSelectedTextDraft(
  read: ReturnType<typeof useDesktopProjectReadController>,
  draft: ReturnType<typeof useDesktopWorkspaceTextDraft>['draft'],
  unit: { id: string; text: string } | null,
  locale: Locale,
) {
  const toast = useToast();
  const layer = read.model?.layerId;
  const latest = useRef({ read, draft, toast });
  latest.current = { read, draft, toast };
  useEffect(() => {
    if (!unit || !layer) return;
    const key = textKey(layer, unit.id);
    let current = true;
    latest.current.draft.syncSaved(key, unit.text);
    void latest.current.read.readTextDraft(unit.id, layer).then(
      (row) => {
        if (current && row) latest.current.draft.restore({ ...row, unitId: key }, unit.text);
      },
      (error: unknown) => {
        // An undo can remove the row before the refreshed selection reaches React.
        // This passive read has no draft to restore. Explicit openBody still reports errors.
        if (error instanceof Error && /(?:^|: )unit is missing$/.test(error.message)) return;
        if (current)
          latest.current.toast.showToast(
            t(locale, 'app.desktopTranscription.prepareTextFailed'),
            'error',
            undefined,
            'prepare-editor',
          );
      },
    );
    return () => {
      current = false;
    };
  }, [read.sessionId, layer, unit, locale]);
}
