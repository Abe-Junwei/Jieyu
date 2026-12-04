import { useCallback, useState } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import { readDesktopProjectHost } from '../desktop/projectReadHost';
import { readOpenProjectSession, rememberOpenProjectSession } from '../desktop/openProjectSession';
import { DesktopProjectCreationDialog } from '../components/desktop/DesktopProjectCreationDialog';
import { DesktopProjectReadPage } from './DesktopProjectReadPage';
import { DesktopRecentProjectsPage } from './DesktopRecentProjectsPage';

/** The opened-project Dashboard replaces the legacy read surface in the next implementation unit. */
export function DesktopHomePage() {
  const [creating, setCreating] = useState(false);
  const [session, setSession] = useState(readOpenProjectSession);
  const host = readDesktopProjectHost();
  const opened = useCallback((id: string) => {
    setCreating(false);
    rememberOpenProjectSession(id);
    setSession(id);
  }, []);
  if (!featureFlags.desktopDashboardV1Enabled || !host || session !== null)
    return <DesktopProjectReadPage />;
  return (
    <>
      <DesktopRecentProjectsPage host={host} onOpened={opened} onCreate={() => setCreating(true)} />
      {creating && (
        <DesktopProjectCreationDialog
          host={host}
          onOpened={opened}
          onClose={() => setCreating(false)}
        />
      )}
    </>
  );
}
