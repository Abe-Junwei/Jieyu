import { useEffect, useRef, useState } from 'react';
import type { DesktopReadHost } from '../../desktop/projectReadHost';
import { rememberOpenProjectSession } from '../../desktop/openProjectSession';
import { createDesktopClient } from '../../app/desktopProjectReadPageAccess';
import { DesktopProjectCreationDialog } from './DesktopProjectCreationDialog';
import { DesktopManuscriptCreationDialog } from '../../pages/DesktopManuscriptCreationDialog';
import { ModalPanel } from '../ui/ModalPanel';
import { PanelButton } from '../ui/PanelButton';
import { t, useLocale } from '../../i18n';

/** Both old workspace entry points use the same configured forms as Dashboard. */
export function DesktopWorkspaceCreationDialog({
  host,
  sessionId: initialSession,
  mode,
  onCreated,
  onClose,
}: {
  host: DesktopReadHost;
  sessionId: string | null;
  mode: 'none' | 'import';
  onCreated: (id: string, sessionId: string) => void;
  onClose: (createdSession?: string) => void;
}) {
  const locale = useLocale();
  const [sessionId, setSessionId] = useState(initialSession);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const createdSession = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (sessionId === null) return;
    let live = true;
    setFailed(false);
    void createDesktopClient({ desktopCall: host.desktopCall })
      .getProjectOverview(sessionId)
      .then((overview) => {
        if (live) setProjectId(overview.project.id);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [host, sessionId, retry]);
  const close = () => onClose(createdSession.current);
  if (sessionId === null)
    return (
      <DesktopProjectCreationDialog
        host={host}
        onClose={close}
        onOpened={(id) => {
          createdSession.current = id;
          rememberOpenProjectSession(id);
          setSessionId(id);
        }}
      />
    );
  if (projectId !== null)
    return (
      <DesktopManuscriptCreationDialog
        host={host}
        sessionId={sessionId}
        projectId={projectId}
        initialMode={mode}
        onClose={close}
        onCreated={(id) => onCreated(id, sessionId)}
      />
    );
  return (
    <ModalPanel
      hideCloseButton
      isOpen
      onClose={close}
      title={t(locale, 'app.workspace.new')}
      closeLabel={t(locale, 'app.dashboard.close')}
      className="desktop-creation-dialog"
      titleClassName="creation-dialog-title"
      headerClassName="creation-dialog-header"
      bodyClassName="creation-dialog-body"
      footerClassName="creation-dialog-footer"
      footer={<PanelButton onClick={close}>{t(locale, 'app.dashboard.cancel')}</PanelButton>}
    >
      <p role="status">
        {t(locale, failed ? 'app.workspace.loadFailed' : 'app.workspace.loading')}
      </p>
      {failed && (
        <PanelButton
          variant="subtle"
          icon="RotateCcw"
          onClick={() => setRetry((value) => value + 1)}
        >
          {t(locale, 'app.dashboard.retry')}
        </PanelButton>
      )}
    </ModalPanel>
  );
}
