import { useEffect, useRef, useState } from 'react';
import { createDesktopClient, type HistoryScope } from '../app/desktopProjectReadPageAccess';
import { IconTipButton } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { subscribeDesktopDomainEvents } from '../desktop/desktopDomainEvents';
import { replayKeyHint } from '../desktop/playbackKeys';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { useLatest } from '../hooks/ui/useLatest';
import { t, useLocale } from '../i18n';
import { DesktopOperationHistoryPanel, type HistoryProps } from './DesktopOperationHistoryPanel';

type Direction = 'undo' | 'redo';
type Props = HistoryProps & {
  prepare?: (show: () => void) => void;
  blockUndo?: boolean;
  disabled?: boolean;
  version: unknown;
  notesVersion?: unknown;
  step: (action: Direction, scope: HistoryScope) => void | Promise<void>;
};

function useAvailableSteps({ host, sessionId, scopeId, version, notesVersion, disabled }: Props) {
  const [state, setState] = useState<{ scope: HistoryScope; undo: boolean; redo: boolean }>();
  const call = host.desktopCall;
  useEffect(() => {
    let generation = 0;
    const client = createDesktopClient({ desktopCall: call });
    const read = async () => {
      const id = ++generation;
      try {
        const result = await client.getHistory(sessionId, scopeId);
        if (id !== generation || result?.scopeId !== scopeId) return;
        const allowed = async (action: Direction) => {
          const row = result[action].at(-1);
          if (!row) return false;
          const others = row.scopeIds.filter((scope) => scope !== scopeId);
          const related = await Promise.all(
            others.map((scope) => client.getHistory(sessionId, scope)),
          );
          return related.every((book) => book[action].at(-1)?.frameId === row.frameId);
        };
        const [undo, redo] = await Promise.all([allowed('undo'), allowed('redo')]);
        if (id === generation) setState({ scope: scopeId, undo, redo });
      } catch {
        if (id === generation) setState(undefined);
      }
    };
    void read();
    const changed = () => {
      void read();
    };
    const unsubscribe = subscribeDesktopDomainEvents((event) => {
      if (event.sessionId === sessionId) changed();
    });
    window.addEventListener('focus', changed);
    return () => {
      generation++;
      unsubscribe();
      window.removeEventListener('focus', changed);
    };
  }, [sessionId, scopeId, call, version, notesVersion, disabled]);
  return state?.scope === scopeId ? state : undefined;
}

export function DesktopHistoryEntry(props: Props) {
  const { prepare, disabled, step } = props;
  const scopeId = props.scopeId;
  const [scope, setScope] = useState<HistoryScope | null>(null);
  const [running, setRunning] = useState(false);
  const blocked = disabled || running;
  const available = useAvailableSteps({ ...props, scopeId, disabled: !!blocked });
  const locale = useLocale();
  const label = t(locale, 'app.history.title');
  const shortcut = /mac/i.test(navigator.platform) ? '⌥⌘Z' : 'Ctrl+Alt+Z';
  const executing = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const activeScope = useLatest(scopeId);
  const open = useLatest(() => {
    const show = () => {
      if (
        scopeId !== activeScope.current ||
        !button.current?.isConnected ||
        button.current.disabled ||
        button.current.closest('[inert]') ||
        document.querySelector('[role="dialog"]')
      )
        return;
      button.current.focus();
      setScope(scopeId);
    };
    if (blocked || document.querySelector('[role="dialog"]')) return;
    if (prepare) prepare(show);
    else show();
  });
  const subscribe = props.host.onOperationHistory;
  useEffect(() => subscribe?.(label + '…', () => open.current()), [label, open, subscribe]);

  return (
    <>
      <div className="history-tools" role="group" aria-label={label}>
        {(['undo', 'redo'] as const).map((action) => {
          const key = replayKeyHint(action);
          const name = t(locale, `transcription.toolbar.${action}`);
          return (
            <IconTipButton
              key={action}
              className="icon-btn"
              label={key ? name + ' · ' + key : name}
              disabled={blocked || (action === 'undo' && props.blockUndo) || !available?.[action]}
              onClick={async () => {
                if (blocked || document.querySelector('[role="dialog"]')) return;
                if (executing.current) return;
                executing.current = true;
                setRunning(true);
                try {
                  await step(action, scopeId);
                } finally {
                  executing.current = false;
                  setRunning(false);
                }
              }}
            >
              <JieyuIcon
                name={action === 'undo' ? 'Undo2' : 'Redo2'}
                aria-hidden
                className={JIEYU_ICON_INLINE}
              />
            </IconTipButton>
          );
        })}
        <IconTipButton
          ref={button}
          className="icon-btn desktop-history-trigger"
          label={label + ' · ' + shortcut}
          aria-haspopup="dialog"
          disabled={blocked}
          onClick={() => open.current()}
        >
          <JieyuIcon name="RotateCcwClock" aria-hidden className={JIEYU_ICON_INLINE} />
        </IconTipButton>
      </div>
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
