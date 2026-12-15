import { useEffect, useRef, useState } from 'react';
import {
  createDesktopClient,
  type ManuscriptDeletePreview,
} from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { useDesktopFormToast } from '../hooks/desktop/useDesktopFormToast';
import { dashboardTitle } from './desktopDashboardDisplay';
import { t, useLocale } from '../i18n';

export function DesktopDashboardDeleteDialog({
  host,
  sessionId,
  id,
  onClose,
  onDeleted,
}: {
  host: DesktopReadHost;
  sessionId: string;
  id: string;
  onClose: () => void;
  onDeleted?: (title: Record<string, string>) => void;
}) {
  const locale = useLocale();
  const { showToast, clearToast } = useDesktopFormToast();
  const [preview, setPreview] = useState<ManuscriptDeletePreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [failed, setFailed] = useState(false);
  const live = useRef(false);
  const pending = useRef(false);
  const attempt = useRef<{ operationId: string; generation: number } | null>(null);
  const client = createDesktopClient({ desktopCall: host.desktopCall });
  const current = () => live.current && readOpenProjectSession() === sessionId;
  const load = async () => {
    setFailed(false);
    try {
      const next = await client.previewManuscriptDelete(sessionId, id);
      if (current()) setPreview(next);
    } catch {
      if (current()) setFailed(true);
    }
  };
  useEffect(() => {
    live.current = true;
    void load();
    return () => {
      live.current = false;
    };
    // Keyed by session and manuscript, independent of overview refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const complete = async () => {
    const refreshed = await emitDesktopDomainEvent({ type: 'project.contentsChanged', sessionId });
    if (current()) {
      clearToast();
      if (preview) onDeleted?.(preview.title);
      onClose();
      if (!refreshed) showToast(t(locale, 'app.workspace.refreshAfterWrite'), 'warning');
    }
  };
  const check = async () => {
    const saved = attempt.current;
    if (!saved) throw new Error('deletion outcome unknown');
    const receipt = await client.inspectManuscriptDelete(
      sessionId,
      id,
      saved.generation,
      saved.operationId,
    );
    if (!current()) return;
    if (receipt.status === 'committed') {
      await client.previewManuscriptDelete(sessionId, id);
      await complete();
    } else if (receipt.status === 'not-submitted') {
      clearToast();
      setUnknown(false);
      attempt.current = null;
      await load();
    } else throw new Error('deletion outcome unknown');
  };
  const run = async () => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      if (unknown) await check();
      else {
        if (
          !preview ||
          preview.running ||
          preview.alreadyDeleted ||
          preview.lifecycleGeneration === undefined
        )
          return;
        attempt.current = {
          operationId: globalThis.crypto.randomUUID(),
          generation: preview.lifecycleGeneration,
        };
        try {
          await client.deleteManuscript(
            sessionId,
            id,
            attempt.current.generation,
            attempt.current.operationId,
          );
          await complete();
        } catch {
          if (!current()) return;
          setUnknown(true);
          await check();
        }
      }
    } catch {
      if (current()) showToast(t(locale, 'app.metadata.unknown'), 'error');
    } finally {
      pending.current = false;
      if (live.current) setBusy(false);
    }
  };
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (busy || unknown) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', unload);
    const stop = host.onTextClose?.((token) =>
      host.reportTextClose?.(busy || unknown ? 'stay' : 'saved', token),
    );
    return () => {
      window.removeEventListener('beforeunload', unload);
      stop?.();
    };
  }, [host, busy, unknown]);
  return (
    <ModalPanel
      hideCloseButton
      isOpen
      onClose={() => {
        if (!busy && !unknown) onClose();
      }}
      closeDisabled={busy || unknown}
      title={t(locale, 'app.workspace.recycleTitle')}
      closeLabel={t(locale, 'app.dashboard.close')}
      className="desktop-creation-dialog"
      titleClassName="creation-dialog-title"
      headerClassName="creation-dialog-header"
      bodyClassName="creation-dialog-body"
      footerClassName="creation-dialog-footer"
      footer={
        <>
          <PanelButton disabled={busy || unknown} onClick={onClose}>
            {t(locale, 'app.dashboard.cancel')}
          </PanelButton>
          <PanelButton
            variant="primary"
            disabled={busy || (!unknown && (!preview || preview.running || preview.alreadyDeleted))}
            onClick={() => void run()}
          >
            {t(locale, unknown ? 'app.metadata.check' : 'app.workspace.recycle')}
          </PanelButton>
        </>
      }
    >
      {preview && (
        <>
          <p>{dashboardTitle(preview.title, locale)}</p>
          <p className="creation-hint">{t(locale, 'app.workspace.recycleHint')}</p>
          {preview.running && <p role="status">{t(locale, 'app.desktopRead.deleteRunning')}</p>}
          {preview.alreadyDeleted && (
            <p role="status">{t(locale, 'app.desktopRead.deleteAlready')}</p>
          )}
        </>
      )}
      {failed && (
        <>
          <p role="alert">{t(locale, 'app.workspace.loadFailed')}</p>
          <PanelButton onClick={() => void load()}>{t(locale, 'app.dashboard.retry')}</PanelButton>
        </>
      )}
      {unknown && <p role="status">{t(locale, 'app.metadata.unknown')}</p>}
    </ModalPanel>
  );
}
