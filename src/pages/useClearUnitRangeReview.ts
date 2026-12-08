import { useCallback, useMemo } from 'react';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import { useToast } from '../contexts/ToastContext';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, type Locale } from '../i18n';

/** Explicit undoable action to clear a unit's source range review mark. */
export function useClearUnitRangeReview(
  locale: Locale,
  host: DesktopReadHost | null,
  sessionId: string | null,
  refresh: () => Promise<unknown>,
) {
  const { showToast } = useToast();
  const call = host?.desktopCall;
  const client = useMemo(() => (call ? createDesktopClient({ desktopCall: call }) : null), [call]);
  return useCallback(
    (unitId: string) => {
      if (!client || !sessionId) return;
      void client
        .clearUnitSourceRangeReview(sessionId, { unitId })
        .then(() => refresh())
        .catch(() => {
          showToast(
            t(locale, 'app.desktopTranscription.sourceAlignment.clearRangeReviewFailed'),
            'error',
          );
        });
    },
    [client, sessionId, refresh, showToast, locale],
  );
}
