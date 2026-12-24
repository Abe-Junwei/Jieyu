import { useEffect, useRef, useState } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import { useToast } from '../contexts/ToastContext';
import { t, type Locale } from '../i18n';
import { useDesktopManuscriptMediaController } from './useDesktopManuscriptMediaController';
import { useDesktopClearAlignment } from './useDesktopClearAlignment';
import { useDesktopVideoFrameEdit } from './useDesktopVideoFrameEdit';
import { DesktopTranscriptionAssignTimeDialog } from './DesktopTranscriptionAssignTimeDialog';
import { beginAlignmentPreview, type AlignmentBegin } from './desktopAlignmentDrag';
type DesktopCall = (sessionId: string, method: string, args: unknown) => Promise<unknown>;
type Target = { unitId: string; scopeKey: string; sessionId: string; operationId: string };
type Pending = { target: Target; startMs: number; endMs: number };
/** Temporary geometry stays in this controller; only confirmation submits an atomic time pair. */
export function useDesktopTranscriptionTiming(
  locale: Locale,
  source: {
    sessionId: string | null;
    scopeKey?: string;
    model?: { manuscriptId: string | null } | null;
    refresh: () => Promise<unknown>;
  },
  desktopCall: DesktopCall | undefined,
  leave: (go: () => void) => void = (go) => go(),
) {
  const { sessionId, refresh } = source,
    scopeKey = source.scopeKey ?? String(sessionId);
  const [target, setTarget] = useState<Target | null>(null);
  const [range, setRange] = useState<{ startMs: number; endMs: number } | null>(null);
  const [unknown, setUnknown] = useState(false),
    [saving, setSaving] = useState(false),
    [error, setError] = useState('');
  const stop = useRef<(() => void) | null>(null),
    pending = useRef<Pending | null>(null);
  const live = useRef({ target, scopeKey, desktopCall });
  live.current = { target, scopeKey, desktopCall };
  const toast = useToast();
  const media = useDesktopManuscriptMediaController({
    locale,
    sessionId,
    scopeKey,
    desktopCall,
    refresh,
    leave,
  });
  const clear = useDesktopClearAlignment({
    locale,
    sessionId,
    scopeKey,
    desktopCall,
    leave,
    refresh,
  });
  const frameEdit = useDesktopVideoFrameEdit({
    sessionId,
    scopeKey,
    model: source.model,
    desktopCall,
    locale,
    refresh,
    leave,
    alignmentPending: saving || unknown,
  });
  useEffect(() => {
    if (!pending.current) {
      setTarget(null);
      setRange(null);
    }
    return () => {
      stop.current?.();
    };
  }, [scopeKey]);
  function focusUnit(unitId: string) {
    requestAnimationFrame(() =>
      Array.from(document.querySelectorAll<HTMLElement>('[data-unit-id]'))
        .find((node) => node.dataset.unitId === unitId)
        ?.focus({ preventScroll: true }),
    );
  }
  function cancel() {
    if (pending.current) return;
    stop.current?.();
    stop.current = null;
    setRange(null);
    setTarget(null);
    if (target) focusUnit(target.unitId);
  }
  function open(unitId: string) {
    if (sessionId === null || pending.current) return;
    leave(() => {
      stop.current?.();
      setRange(null);
      setError('');
      setTarget({ unitId, scopeKey, sessionId, operationId: crypto.randomUUID() });
    });
  }
  async function perform(operation: Pending) {
    const call = live.current.desktopCall;
    if (!call) throw new Error('desktop host is missing');
    pending.current = operation;
    setSaving(true);
    setError('');
    try {
      await createDesktopClient({ desktopCall: call }).assignUnitTime(
        operation.target.sessionId,
        { unitId: operation.target.unitId, startMs: operation.startMs, endMs: operation.endMs },
        operation.target.operationId,
      );
      pending.current = null;
      setUnknown(false);
      if (live.current.target === operation.target) {
        stop.current?.();
        setTarget(null);
        setRange(null);
      }
      if (live.current.scopeKey === operation.target.scopeKey) {
        toast.showToast(t(locale, 'app.desktopTranscription.commandSaved'), 'success');
        try {
          await refresh();
          focusUnit(operation.target.unitId);
        } catch {
          toast.showToast(
            t(locale, 'app.desktopTranscription.assignTimeRefreshFailed'),
            'error',
            0,
          );
        }
      }
    } catch (failure) {
      const uncertain = failure instanceof Error && failure.message === 'edit outcome is unknown';
      setUnknown(uncertain);
      if (!uncertain) {
        pending.current = null;
        // A definitive rejection has no receipt; a corrected payload gets a new identity.
        setTarget((current) =>
          current === operation.target ? { ...current, operationId: crypto.randomUUID() } : current,
        );
      }
      setError(
        t(
          locale,
          uncertain
            ? 'app.desktopTranscription.untimedUnknown'
            : 'app.desktopTranscription.untimedFailed',
        ),
      );
      throw failure;
    } finally {
      setSaving(false);
    }
  }
  const begin: AlignmentBegin = (event, msAt) => {
    if (!target || target.scopeKey !== scopeKey || pending.current) return;
    stop.current?.();
    stop.current = beginAlignmentPreview(event, msAt, setRange, () => {
      stop.current = null;
    });
  };
  const shown = target?.scopeKey === scopeKey ? target : null;
  return {
    frameEdit,
    open,
    clear: clear.ask,
    detachMedia: media.ask,
    alignment:
      featureFlags.desktopTranscriptionUntimedEnabled && shown ? { begin, range } : undefined,
    preview:
      featureFlags.desktopTranscriptionUntimedEnabled && shown && range
        ? { unitId: shown.unitId, ...range }
        : undefined,
    dialog: (
      <>
        {shown ? (
          <DesktopTranscriptionAssignTimeDialog
            key={`${shown.sessionId}/${shown.unitId}`}
            locale={locale}
            unitId={shown.unitId}
            inline={featureFlags.desktopTranscriptionUntimedEnabled}
            frozen={unknown || saving}
            previewRange={range}
            onCancel={cancel}
            onSave={async (startMs, endMs) => {
              if (live.current.target !== shown || live.current.scopeKey !== shown.scopeKey)
                throw new Error('assign target changed');
              await perform(pending.current ?? { target: shown, startMs, endMs });
            }}
          />
        ) : unknown ? (
          <p role="alert">
            {error}
            <button
              type="button"
              className="btn btn-secondary"
              disabled={saving}
              onClick={() => {
                const operation = pending.current;
                if (operation) void perform(operation).catch(() => undefined);
              }}
            >
              {t(locale, 'app.desktopRead.leaveRetry')}
            </button>
          </p>
        ) : null}
        {clear.dialog}
        {media.dialog}
      </>
    ),
  };
}
