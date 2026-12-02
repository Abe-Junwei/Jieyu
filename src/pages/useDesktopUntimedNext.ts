import { useToast } from '../contexts/ToastContext';
import { useRef, useState } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import { createDesktopClient, type UnitNextInput } from '../app/desktopProjectReadPageAccess';
import { t } from '../i18n';
import { viewFailure } from './desktopTranscriptionViewHost';
import { untimedScopeKey, type UntimedCommandInput } from './desktopUntimedCommandContext';
export function useDesktopUntimedNext(
  input: UntimedCommandInput & {
    defer: (go: () => void) => boolean;
    blocked: boolean;
    onEditRequest: (request: { layerId: string; unitId: string; nonce: string }) => void;
  },
) {
  const toast = useToast();
  const live = useRef(input);
  live.current = input;
  const flight = useRef(false);
  const pendingNext = useRef<{
    input: UnitNextInput;
    sessionId: string;
    id: string;
    key: string;
  } | null>(null);
  const [busy, setBusy] = useState(false),
    [frozen, setFrozen] = useState(false),
    [error, setError] = useState('');
  const keyOf = untimedScopeKey;
  const same = (key: string) => key === keyOf(live.current);
  const report = (failure: unknown) =>
    setError(
      viewFailure(
        failure,
        t(
          input.locale,
          failure instanceof Error && failure.message === 'edit outcome is unknown'
            ? 'app.desktopTranscription.untimedUnknown'
            : 'app.desktopTranscription.untimedFailed',
        ),
      ),
    );
  async function next(layerId: string, unitId: string, text: string, baseBody: string) {
    const seen = live.current;
    if (
      !featureFlags.desktopTranscriptionUntimedEnabled ||
      (seen.textWorkflow === false && !pendingNext.current) ||
      flight.current ||
      (input.blocked && !pendingNext.current) ||
      !seen.sessionId ||
      !seen.desktopCall ||
      !text.trim()
    )
      return;
    flight.current = true;
    setBusy(true);
    setError('');
    try {
      if (!pendingNext.current) {
        if (!(await seen.prepareText())) return;
        if (input.defer(() => void next(layerId, unitId, text, baseBody))) return;
        pendingNext.current = {
          input: { unitId, textLayerId: layerId, text, baseBody },
          sessionId: seen.sessionId,
          id: crypto.randomUUID(),
          key: keyOf(live.current),
        };
      }
      const pending = pendingNext.current;
      const result = await createDesktopClient({ desktopCall: seen.desktopCall }).saveAndNext(
        pending.sessionId,
        pending.input,
        pending.id,
      );
      pendingNext.current = null;
      setFrozen(false);
      if (!same(pending.key)) return;
      seen.committedText();
      toast.showToast(t(input.locale, 'app.desktopTranscription.commandSaved'), 'success');
      try {
        await seen.refresh();
      } catch {
        setError(t(input.locale, 'app.desktopTranscription.commandRefreshFailed'));
        return;
      }
      if (result[0] && same(pending.key))
        input.onEditRequest({ layerId, unitId: result[0].id, nonce: pending.id });
    } catch (failure) {
      const unknown = failure instanceof Error && failure.message === 'edit outcome is unknown';
      setFrozen(unknown);
      if (!unknown) pendingNext.current = null;
      report(failure);
    } finally {
      flight.current = false;
      setBusy(false);
    }
  }
  return {
    next,
    busy,
    frozen,
    error,
    pending: pendingNext.current !== null,
    retry: () => {
      const p = pendingNext.current;
      if (p) void next(p.input.textLayerId, p.input.unitId, p.input.text, p.input.baseBody);
    },
  };
}
