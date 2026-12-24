import { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import { PanelButton } from '../components/ui/PanelButton';
import { useToast } from '../contexts/ToastContext';
import { tf, t, useLocale } from '../i18n';

type Check = {
  busy: boolean;
  count: number;
  issue?: 'conflict' | 'not-found' | 'failed' | undefined;
};
export function ImportOutcomePanel({
  host,
  sessionId,
  operation,
  locate,
  setBlocked,
}: {
  host: DesktopReadHost;
  sessionId: string;
  operation: string;
  locate: (id: string) => void;
  setBlocked: (value: boolean) => void;
}) {
  const locale = useLocale();
  const { showToast } = useToast();
  const callbacks = useRef({ locate, showToast, locale });
  useEffect(() => {
    callbacks.current = { locate, showToast, locale };
  });
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<Check>({ busy: !!operation, count: 0 });
  const { desktopCall } = host;
  useLayoutEffect(() => {
    setBlocked(true);
  }, [desktopCall, sessionId, operation, retry, setBlocked]);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    const client = createDesktopClient({ desktopCall });
    const progress = setTimeout(() => {
      if (!stopped) setState((s) => ({ ...s, busy: true }));
    }, 250);
    const read = async (again: boolean) => {
      try {
        const rows = await Promise.race([
          client.reconcilePendingImports(sessionId),
          new Promise<never>((_, reject) => {
            deadline = setTimeout(() => reject(Error('import status timeout')), 10000);
          }),
        ]);
        clearTimeout(deadline);
        if (stopped) return;
        let count = 0,
          assetId = '',
          unavailable = false,
          pending = false;
        let issue: Check['issue'];
        for (const { ticket, outcome } of rows) {
          if (ticket.method !== 'assets.import' || outcome.status === 'wrong-library') continue;
          if (outcome.status === 'committed') {
            const id = outcome.items.find((item) => item.kind === 'asset')?.id;
            if (id && (!assetId || ticket.operationId === operation)) assetId = id;
          } else if (outcome.status === 'unavailable') unavailable = true;
          else {
            count++;
            if (outcome.status === 'pending') pending = true;
            else if (outcome.status === 'conflict') issue = 'conflict';
            else issue ??= 'not-found';
            continue;
          }
          client.acknowledgeImportOutcome(ticket);
        }
        const ui = callbacks.current;
        if (unavailable) ui.showToast(t(ui.locale, 'app.naming.unavailable'), 'warning');
        if (assetId) {
          const refreshed = await emitDesktopDomainEvent({
            type: 'project.metadataSaved',
            sessionId,
          });
          if (stopped) return;
          ui.showToast(
            t(ui.locale, refreshed ? 'app.naming.confirmed' : 'app.workspace.refreshAfterWrite'),
            refreshed ? 'success' : 'warning',
            undefined,
            'asset-import-result',
          );
          ui.locate(assetId);
        }
        clearTimeout(progress);
        // A missing or mismatched historical ticket is never a reason to replay a write
        // or prevent starting another import. Only an active submission holds the entry.
        setBlocked(pending);
        if (pending && again) {
          setState({ busy: true, count });
          timer = setTimeout(() => void read(false), 1200);
        } else setState({ busy: false, count, issue: pending ? undefined : issue });
      } catch {
        clearTimeout(progress);
        clearTimeout(deadline);
        if (!stopped) {
          setBlocked(true);
          setState((s) => ({ ...s, busy: false, issue: 'failed' }));
        }
      }
    };
    void read(true);
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(deadline);
      clearTimeout(progress);
    };
  }, [desktopCall, sessionId, operation, retry, setBlocked]);
  if (!state.busy && !state.count && !state.issue) return null;
  return (
    <div className="asset-import-status">
      <span role="status">
        {state.busy
          ? t(locale, 'app.naming.checking')
          : state.issue === 'failed'
            ? t(locale, 'app.workspace.loadFailed')
            : state.issue === 'not-found'
              ? t(locale, 'app.naming.not-found')
              : state.issue === 'conflict'
                ? t(locale, 'app.naming.mismatch')
                : tf(locale, 'app.naming.outstanding', { count: state.count })}
      </span>
      {!state.busy && (
        <PanelButton
          variant="ghost"
          size="compact"
          onClick={() => {
            setState({ ...state, busy: true });
            setRetry((n) => n + 1);
          }}
        >
          {t(locale, 'app.naming.read')}
        </PanelButton>
      )}
    </div>
  );
}
