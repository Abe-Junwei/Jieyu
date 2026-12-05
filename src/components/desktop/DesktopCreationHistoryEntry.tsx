import { useRef, useState } from 'react';
import type { DesktopReadHost } from '../../desktop/projectReadHost';
import { DesktopCreationHistoryDialog } from './DesktopCreationHistoryDialog';
import { ContextMenu } from '../ContextMenu';
import { JieyuIcon } from '../ui/JieyuIcon';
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
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  return (
    <>
      <button
        ref={trigger}
        className="icon-btn"
        disabled={disabled}
        aria-label={t(locale, 'app.center.recentMore')}
        aria-haspopup="menu"
        aria-expanded={menu !== null}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setMenu({ x: r.left, y: r.bottom + 4 });
        }}
      >
        <JieyuIcon name="EllipsisVertical" />
      </button>
      {menu && (
        <ContextMenu
          appearance="desktop-transcription"
          {...menu}
          onClose={() => setMenu(null)}
          items={[{ label: t(locale, 'app.creationHistory.open'), onClick: () => setOpen(true) }]}
        />
      )}
      {open && (
        <DesktopCreationHistoryDialog
          host={host}
          onClose={() => {
            setOpen(false);
            trigger.current?.focus();
          }}
          onOpened={(id) => {
            setOpen(false);
            onOpened(id);
          }}
        />
      )}
    </>
  );
}
