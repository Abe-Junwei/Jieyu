import { useToast } from '../contexts/ToastContext';
import { useCallback, useRef, useState } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, tf, useLocale } from '../i18n';
import { PanelButton } from '../components/ui/PanelButton';
import { FieldworkBatchDialog } from './FieldworkBatchDialog';
import '../styles/pages/dashboard-batch-selection.css';

type Item = { id: string; name: string };
export type DashboardSelection = {
  ids: ReadonlySet<string>;
  toggle: (id: string, control: HTMLInputElement) => void;
};

export function useDashboardBatchSelection({
  host,
  sessionId,
  kind,
  filter,
  select,
  disabled,
  refresh,
}: {
  host: DesktopReadHost;
  sessionId: string;
  kind: 'asset' | 'manuscript';
  filter: string;
  select: (ids: ReadonlySet<string>) => Item[];
  disabled: boolean;
  refresh: () => Promise<unknown>;
}) {
  const locale = useLocale();
  const { dismissToast } = useToast();
  const scope = JSON.stringify([sessionId, kind, filter]);
  const [selected, setSelected] = useState<{ scope: string; ids: Set<string>; lost?: boolean }>({
    scope,
    ids: new Set(),
  });
  const [draft, setDraft] = useState<{ sessionId: string; items: Item[] } | null>(null);
  const lastCheck = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  const trackButton = useCallback((node: HTMLButtonElement | null) => {
    if (!node && document.activeElement === button.current) {
      const previous = lastCheck.current;
      const list = previous?.closest('.dashboard-collection');
      requestAnimationFrame(() => {
        if (document.activeElement !== document.body) return;
        const target = previous?.isConnected
          ? previous
          : list?.querySelector<HTMLInputElement>('[data-dashboard-batch-check]');
        target?.focus();
      });
    }
    button.current = node;
  }, []);
  if (selected.scope !== scope) setSelected({ scope, ids: new Set() });
  if (draft && draft.sessionId !== sessionId) setDraft(null);
  if (!featureFlags.desktopParticipantsEnabled || !featureFlags.desktopFieldworkPanelsEnabled)
    return { selection: undefined, button: null, dialog: null, notice: null };
  const chosen = selected.ids.size === 0 ? [] : select(selected.ids);
  // Never turn a stale selection into an edit of just the surviving subset.
  const incomplete = selected.ids.size !== chosen.length;
  if (selected.scope === scope && !draft && incomplete)
    setSelected({ scope, ids: new Set(), lost: true });
  const selection: DashboardSelection = {
    ids: selected.ids,
    toggle(id, control) {
      dismissToast('asset-form-success');
      lastCheck.current = control;
      const ids = new Set(selected.ids);
      if (ids.has(id)) ids.delete(id);
      else ids.add(id);
      setSelected({ scope, ids });
    },
  };
  return {
    selection,
    notice: selected.lost === true && (
      <p role="status">{t(locale, 'app.batch.selectionChanged')}</p>
    ),
    button: !incomplete && chosen.length > 0 && (
      <PanelButton
        ref={trackButton}
        size="compact"
        variant="subtle"
        className="dashboard-collection-action"
        data-dashboard-batch-open=""
        disabled={disabled}
        onClick={() => setDraft({ sessionId, items: chosen })}
      >
        {tf(locale, 'app.batch.open', { count: chosen.length })}
      </PanelButton>
    ),
    dialog: draft && draft.sessionId === sessionId && (
      <FieldworkBatchDialog
        host={host}
        sessionId={sessionId}
        kind={kind}
        items={draft.items}
        onClose={(saved) => {
          setDraft(null);
          if (saved) {
            setSelected({ scope, ids: new Set() });
            void refresh();
            const control = lastCheck.current;
            requestAnimationFrame(() => {
              if (control?.isConnected) control.focus();
            });
          } else button.current?.focus();
        }}
      />
    ),
  };
}
