import { useEffect, useRef, useState } from 'react';
import { IconTipButton } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { useLatest } from '../hooks/ui/useLatest';
import { t, useLocale } from '../i18n';
import { DesktopOperationHistoryPanel, type HistoryProps } from './DesktopOperationHistoryPanel';

export function DesktopHistoryEntry({
  prepare,
  ...props
}: HistoryProps & { prepare?: (show: () => void) => void }) {
  const [scope, setScope] = useState<HistoryProps['scopeId'] | null>(null);
  const label = t(useLocale(), 'app.history.title');
  const shortcut = /mac/i.test(navigator.platform) ? '⌥⌘Z' : 'Ctrl+Alt+Z';
  const button = useRef<HTMLButtonElement>(null);
  const activeScope = useLatest(props.scopeId);
  const open = useLatest(() => {
    const id = props.scopeId;
    const show = () => {
      if (
        id !== activeScope.current ||
        !button.current?.isConnected ||
        button.current.closest('[inert]') ||
        document.querySelector('[role="dialog"]')
      )
        return;
      button.current.focus();
      setScope(id);
    };
    if (document.querySelector('[role="dialog"]')) return;
    if (prepare) prepare(show);
    else show();
  });
  const subscribe = props.host.onOperationHistory;
  useEffect(() => subscribe?.(label + '…', () => open.current()), [label, open, subscribe]);
  return (
    <>
      <IconTipButton
        ref={button}
        className="icon-btn desktop-history-trigger"
        label={label + ' · ' + shortcut}
        aria-haspopup="dialog"
        onClick={() => open.current()}
      >
        <JieyuIcon name="RotateCcwClock" aria-hidden className={JIEYU_ICON_INLINE} />
      </IconTipButton>
      {scope && (
        <DesktopOperationHistoryPanel
          {...props}
          scopeId={scope}
          onClose={() => {
            setScope(null);
            button.current?.focus();
          }}
        />
      )}
    </>
  );
}
