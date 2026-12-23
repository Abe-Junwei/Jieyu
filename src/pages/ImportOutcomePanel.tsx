import { useState, useEffect } from 'react';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { tf, t, useLocale } from '../i18n';
import { assetDialogClasses } from './DesktopAssetPreview';

type Results = Awaited<
  ReturnType<ReturnType<typeof createDesktopClient>['reconcilePendingImports']>
>;
export function ImportOutcomePanel({
  host,
  sessionId,
  operation,
}: {
  host: DesktopReadHost;
  sessionId: string;
  operation: string;
}) {
  const locale = useLocale();
  const [results, setResults] = useState<Results>([]);
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(true);
  const [dismissed, setDismissed] = useState(false);
  const { desktopCall } = host;
  useEffect(() => {
    let stopped = false;
    setBusy(true);
    setFailed(false);
    void createDesktopClient({ desktopCall })
      .reconcilePendingImports(sessionId)
      .then((rows) => {
        if (stopped) return;
        const relevant = rows.filter(
          (row) => row.ticket.method === 'assets.import' && row.outcome.status !== 'wrong-library',
        );
        setResults([
          ...relevant.filter((r) => r.ticket.operationId === operation),
          ...relevant.filter((r) => r.ticket.operationId !== operation),
        ]);
        if (relevant.some((row) => row.outcome.status === 'committed'))
          void emitDesktopDomainEvent({ type: 'project.metadataSaved', sessionId });
      })
      .catch(() => {
        if (!stopped) setFailed(true);
      })
      .finally(() => {
        if (!stopped) setBusy(false);
      });
    return () => {
      stopped = true;
    };
  }, [desktopCall, sessionId, operation, retry]);
  const [position, setPosition] = useState(0);
  const current = results[position] ?? results[0];
  if (!current && !failed) return null;
  if (dismissed)
    return (
      <PanelButton
        variant="subtle"
        size="compact"
        onClick={() => {
          setDismissed(false);
          setBusy(true);
          setRetry((r) => r + 1);
        }}
      >
        {failed
          ? t(locale, 'app.dashboard.retry')
          : tf(locale, 'app.naming.outstanding', { count: results.length })}
      </PanelButton>
    );
  const outcome = failed || busy ? undefined : current?.outcome;
  const status = outcome?.status;
  const acknowledged = status === 'committed' || status === 'unavailable';
  const later = () => setDismissed(true);
  const act = () => {
    if (current && acknowledged) {
      try {
        createDesktopClient({ desktopCall }).acknowledgeImportOutcome(current.ticket);
        setResults((rest) => rest.filter((row) => row !== current));
        setPosition(0);
        if (results.length > 1) {
          setBusy(true);
          setRetry((r) => r + 1);
        }
      } catch {
        setFailed(true);
      }
    } else setRetry((r) => r + 1);
  };
  return (
    <ModalPanel
      {...assetDialogClasses}
      hideCloseButton
      className={assetDialogClasses.className + ' naming-dialog'}
      isOpen
      onClose={later}
      title={t(locale, status === 'committed' ? 'app.naming.confirmed' : 'app.naming.check')}
      closeLabel={t(locale, 'app.dashboard.close')}
      footer={
        <div className="metadata-actions">
          {results.length > 1 && (
            <PanelButton
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                setPosition((results.indexOf(current!) + 1) % results.length);
                setRetry((r) => r + 1);
              }}
            >
              {t(locale, 'app.naming.skip')}
            </PanelButton>
          )}
          <PanelButton variant="ghost" onClick={later}>
            {t(locale, 'app.naming.later')}
          </PanelButton>
          <PanelButton variant="primary" disabled={busy} onClick={act}>
            {t(locale, acknowledged ? 'app.naming.ack' : 'app.naming.read')}
          </PanelButton>
        </div>
      }
    >
      <div role="status">
        {busy
          ? t(locale, 'app.workspace.loading')
          : failed
            ? t(locale, 'app.workspace.loadFailed')
            : outcome?.status === 'committed'
              ? outcome.items.map((item) => (
                  <p key={item.id} dir="auto">
                    {item.name}
                  </p>
                ))
              : t(
                  locale,
                  status === 'pending' || status === 'not-found' || status === 'unavailable'
                    ? `app.naming.${status}`
                    : 'app.naming.mismatch',
                )}
      </div>
      {current && (
        <div>
          {t(locale, 'app.naming.operation')} · {current.ticket.operationId.slice(0, 8)}…
          {current.ticket.operationId.slice(-4)}
        </div>
      )}
      <span className="dialog-field-hint">
        {t(locale, acknowledged ? 'app.naming.ackHint' : 'app.naming.explain')}
      </span>
    </ModalPanel>
  );
}
