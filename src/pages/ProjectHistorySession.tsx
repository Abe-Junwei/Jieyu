import { DesktopHistoryEntry } from './DesktopHistoryEntry';
import { featureFlags } from '../ai/config/featureFlags';
import type { useDesktopMetadataController } from './useDesktopMetadataController';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import {
  createContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  createDesktopClient,
  EDIT_OUTCOME_UNKNOWN,
  type HistoryScope,
} from '../app/desktopProjectReadPageAccess';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { edgeKeyAction } from '../desktop/edgeKeys';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import { useLatest } from '../hooks/ui/useLatest';
import { useToast } from '../contexts/ToastContext';
import { t, useLocale } from '../i18n';

type Attempt = {
  sessionId: string;
  action: 'undo' | 'redo';
  request: Parameters<ReturnType<typeof createDesktopClient>['undoHistory']>[1];
  operationId: string;
};
type Editor = { dirty: boolean; blocked: boolean; refresh: () => Promise<void> };
export function blocksHistory(
  model: ReturnType<typeof useDesktopMetadataController>,
  editing = false,
) {
  return (
    !model.snapshot ||
    model.dirty ||
    model.recordOpen ||
    editing ||
    model.busy ||
    model.unknown ||
    model.failed ||
    !!model.conflict ||
    model.leaving
  );
}
export const ProjectHistoryContext = createContext<{
  editor: RefObject<Editor | null>;
  toolbar: (blocked: boolean, version: unknown) => ReactNode;
  busy: boolean;
} | null>(null);

// Keep the row target while focus moves from a manuscript to its toolbar commands.
function useDashboardTarget(dashboard: boolean, sessionId: string | null) {
  const [target, setTarget] = useState<string>();
  useLayoutEffect(() => {
    setTarget(undefined);
    if (!dashboard) return;
    const track = (event: Event) => {
      const el = event.target;
      if (!(el instanceof Element) || el.closest('.history-tools,[role="dialog"]')) return;
      setTarget(el.closest<HTMLElement>('[data-manuscript-id]')?.dataset.manuscriptId);
    };
    document.addEventListener('focusin', track);
    document.addEventListener('pointerdown', track, true);
    return () => {
      document.removeEventListener('focusin', track);
      document.removeEventListener('pointerdown', track, true);
    };
  }, [dashboard, sessionId]);
  return dashboard ? target : undefined;
}

export function ProjectHistorySession({
  host,
  sessionId,
  projectId,
  info,
  disabled,
  children,
}: {
  host: DesktopReadHost;
  sessionId: string | null;
  projectId: string | undefined;
  info: boolean;
  disabled: boolean;
  children: ReactNode;
}) {
  const locale = useLocale();
  const { showToast } = useToast();
  const editor = useRef<Editor>(null);
  const manuscript = useDashboardTarget(!info, sessionId);
  const selectedScope: HistoryScope = manuscript
    ? `manuscript/${manuscript}`
    : `project/${projectId}`;
  const [blockedProof, setBlockedProof] = useState(false);
  const [unknown, setUnknown] = useState<Attempt | null>(null);
  const unresolved = unknown?.sessionId === sessionId ? unknown : null;
  const live = useRef(false);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const current = useLatest({ sessionId, projectId, info, disabled });
  const client = createDesktopClient({ desktopCall: host.desktopCall });
  const active = (id: string) =>
    live.current && current.current.sessionId === id && readOpenProjectSession() === id;
  const refreshEditor = async () => {
    if (!current.current.info || !editor.current) return;
    if (editor.current.dirty) throw Error('Unsaved changes');
    await editor.current.refresh();
  };
  const refresh = async (id: string) => {
    let ok = await emitDesktopDomainEvent({ type: 'history.moved', sessionId: id });
    if (!active(id)) return;
    try {
      await refreshEditor();
    } catch {
      ok = false;
    }
    if (!ok && active(id)) showToast(t(locale, 'app.history.refresh'), 'warning');
  };
  const check = async () => {
    if (!unresolved || pending.current) return;
    const { sessionId: id, action, request, operationId } = unresolved;
    pending.current = true;
    setBusy(true);
    try {
      const result = await client.inspectHistoryStep(id, action, request, operationId);
      if (result.status === 'conflict') throw Error('history receipt conflict');
      if (result.status === 'committed') await refresh(id);
      else if (active(id)) showToast(t(locale, 'app.history.failed'), 'error');
      setUnknown(null);
    } catch {
      if (active(id)) showToast(t(locale, 'app.history.unknown'), 'warning');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const ready = () =>
    sessionId &&
    projectId &&
    active(sessionId) &&
    !disabled &&
    !unresolved &&
    !blockedProof &&
    !document.querySelector('[role="dialog"],[role="alertdialog"],[role="menu"]:not([hidden])');
  const eligible = () => ready() && (!info || editor.current?.blocked === false);
  const move = async (action: 'undo' | 'redo', scopeId: HistoryScope) => {
    if (!sessionId || pending.current || !eligible()) return;
    pending.current = true;
    setBusy(true);
    const valid = () =>
      eligible() &&
      !current.current.disabled &&
      current.current.info === info &&
      current.current.projectId === projectId;
    try {
      const book = await client.getHistory(sessionId, scopeId);
      const frame = book[action].at(-1);
      if (!valid() || !frame) return;
      const books = await Promise.all(
        frame.scopeIds.map((id) => (id === scopeId ? book : client.getHistory(sessionId, id))),
      );
      if (!valid()) return;
      if (books.some((book) => book[action].at(-1)?.frameId !== frame.frameId)) {
        showToast(t(locale, 'app.history.failed'), 'warning');
        return;
      }
      const request = {
        scopeId,
        frameId: frame.frameId,
        revisions: Object.fromEntries(books.map((item) => [item.scopeId, item.revision])),
      };
      const operationId = crypto.randomUUID();
      try {
        await (action === 'undo'
          ? client.undoHistory(sessionId, request, operationId)
          : client.redoHistory(sessionId, request, operationId));
      } catch (error) {
        if (error instanceof Error && error.message === EDIT_OUTCOME_UNKNOWN) {
          setUnknown({ sessionId, action, request, operationId });
          return;
        }
        throw error;
      }
      await refresh(sessionId);
    } catch (error) {
      if (!active(sessionId)) return;
      if (String(error).includes('participant proof referenced')) setBlockedProof(true);
      else showToast(t(locale, 'app.history.failed'), 'error');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const onKey = useLatest((event: KeyboardEvent) => {
    const action = edgeKeyAction(event);
    if ((action !== 'undo' && action !== 'redo') || !ready()) return;
    // Chromium can undo a blurred field even when the project command is blocked.
    event.preventDefault();
    if (event.repeat) return;
    void move(action, selectedScope);
  });
  useLayoutEffect(() => {
    live.current = true;
    const listener = (event: KeyboardEvent) => onKey.current(event);
    window.addEventListener('keydown', listener);
    return () => {
      live.current = false;
      window.removeEventListener('keydown', listener);
    };
  }, [onKey]);
  const toolbar = (blocked: boolean, version: unknown) =>
    featureFlags.desktopOperationHistoryV1Enabled && sessionId && projectId ? (
      <DesktopHistoryEntry
        key={sessionId}
        host={host}
        sessionId={sessionId}
        scopeId={selectedScope}
        version={version}
        disabled={blocked || disabled || busy || !!unresolved}
        step={move}
        refresh={refreshEditor}
      />
    ) : null;
  const closeProofBlock = () => {
    if (!unresolved) setBlockedProof(false);
  };
  return (
    <ProjectHistoryContext.Provider value={{ editor, busy, toolbar }}>
      {children}
      <ModalPanel
        isOpen={blockedProof || !!unresolved}
        hideCloseButton
        onClose={closeProofBlock}
        title={t(locale, unresolved ? 'app.history.title' : 'app.history.proofBlockTitle')}
        className="desktop-creation-dialog"
        titleClassName="creation-dialog-title"
        headerClassName="creation-dialog-header"
        bodyClassName="creation-dialog-body"
        footerClassName="creation-dialog-footer"
        footer={
          unresolved ? (
            <PanelButton disabled={busy} onClick={() => void check()}>
              {t(locale, 'app.history.check')}
            </PanelButton>
          ) : (
            <PanelButton onClick={closeProofBlock}>{t(locale, 'app.history.close')}</PanelButton>
          )
        }
      >
        {unresolved ? (
          <p>{t(locale, 'app.history.unknown')}</p>
        ) : (
          <>
            <p>{t(locale, 'app.history.proofInUse')}</p>
            <p className="participant-field-hint">{t(locale, 'app.history.proofUnchanged')}</p>
          </>
        )}
      </ModalPanel>
    </ProjectHistoryContext.Provider>
  );
}
