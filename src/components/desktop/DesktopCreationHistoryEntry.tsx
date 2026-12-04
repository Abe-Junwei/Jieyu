import { useState } from 'react';
import type { DesktopReadHost } from '../../desktop/projectReadHost';
import { DesktopCreationHistoryDialog } from './DesktopCreationHistoryDialog';
import { PanelButton } from '../ui/PanelButton';
import { t, useLocale } from '../../i18n';

export function DesktopCreationHistoryEntry({
  host,
  onOpened,
  disabled = false,
}: {
  host: DesktopReadHost;
  onOpened: (id: string) => void;
  disabled?: boolean;
}) {
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <>
      <PanelButton variant="ghost" disabled={disabled} onClick={() => setOpen(true)}>
        {t(locale, 'app.creationHistory.open')}
      </PanelButton>
      {open && (
        <DesktopCreationHistoryDialog
          host={host}
          onClose={() => setOpen(false)}
          onOpened={(id) => {
            setOpen(false);
            onOpened(id);
          }}
        />
      )}
    </>
  );
}
