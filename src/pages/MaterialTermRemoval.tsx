import { useState } from 'react';
import {
  EDIT_OUTCOME_UNKNOWN,
  type MaterialTerm,
  type createDesktopClient,
} from '../app/desktopProjectReadPageAccess';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { t, useLocale } from '../i18n';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';

export function MaterialTermRemoval({
  terms,
  client,
  sessionId,
  removed,
  disabled,
}: {
  terms: MaterialTerm[];
  client: ReturnType<typeof createDesktopClient>;
  sessionId: string;
  removed: (id: string) => void;
  disabled: boolean;
}) {
  const locale = useLocale();
  const [id, select] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<string>();
  const [error, setError] = useState(false);
  const item = terms.find((term) => term.id === id);
  const close = () => {
    select(null);
    setError(false);
    setPending(undefined);
  };
  async function remove(term: MaterialTerm) {
    const op = pending ?? crypto.randomUUID();
    setBusy(true);
    try {
      await client.materialTerms.remove(
        sessionId,
        { id: term.id, expectedRevision: term.revision },
        op,
      );
      removed(term.id);
      close();
      void emitDesktopDomainEvent({ type: 'project.metadataSaved', sessionId });
    } catch (e) {
      if (e instanceof Error && e.message === EDIT_OUTCOME_UNKNOWN) setPending(op);
      else {
        setPending(undefined);
        setError(true);
      }
    } finally {
      setBusy(false);
    }
  }
  const title = t(locale, 'app.material.correct');
  if (!terms.length) return null;
  return (
    <>
      <PanelButton size="compact" variant="ghost" disabled={disabled} onClick={() => select('')}>
        {title}
      </PanelButton>
      {id !== null && (
        <ModalPanel
          isOpen
          hideCloseButton
          title={title}
          closeDisabled={busy}
          onClose={close}
          closeLabel={t(locale, 'app.dashboard.close')}
          footer={
            <>
              <PanelButton disabled={busy} onClick={close}>
                {t(locale, 'app.dashboard.cancel')}
              </PanelButton>
              <PanelButton
                variant="danger"
                disabled={!item || busy || disabled}
                onClick={() => item && void remove(item)}
              >
                {t(locale, pending ? 'app.material.retryRemoval' : 'app.material.delete')}
              </PanelButton>
            </>
          }
        >
          <p>{t(locale, 'app.material.correctHint')}</p>
          <select
            className="input"
            aria-label={title}
            disabled={busy || !!pending}
            value={id}
            onChange={(e) => {
              select(e.target.value);
              setError(false);
            }}
          >
            <option value="" disabled>
              {title}
            </option>
            {terms.map((term) => (
              <option value={term.id} key={term.id}>
                {t(locale, `app.material.${term.kind}`)} · {term.label}
              </option>
            ))}
          </select>
          {error && <p role="alert">{t(locale, 'app.material.retained')}</p>}
          {pending && <p role="alert">{t(locale, 'app.material.unknown')}</p>}
        </ModalPanel>
      )}
    </>
  );
}
