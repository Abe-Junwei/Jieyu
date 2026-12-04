import { useEffect, useRef, useState } from 'react';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type {
  ProjectCreationHistoryView,
  ProjectCreationRecovery,
} from '../desktop/projectCreationTypes';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import { useToast } from '../contexts/ToastContext';
import { t, tf, useLocale } from '../i18n';

export function useDesktopCreationHistoryController(host: DesktopReadHost) {
  const locale = useLocale();
  const { showToast } = useToast();
  const [view, setView] = useState<ProjectCreationHistoryView | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [valid, setValid] = useState(false);
  const [confirm, setConfirm] = useState<'clear' | { abandon: string } | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const [recovery, setRecovery] = useState<Extract<
    ProjectCreationRecovery,
    { status: 'granted' }
  > | null>(null);
  const flight = useRef(false);
  const live = useRef(false);
  const session = useRef(readOpenProjectSession());
  const current = () => live.current && session.current === readOpenProjectSession();
  const load = async () => {
    if (flight.current) return;
    flight.current = true;
    setBusy(true);
    setFailed(false);
    try {
      if (!host.listProjectCreations) throw new Error('unavailable');
      const result = await host.listProjectCreations();
      if (!current()) return;
      if (result.status !== 'ready') throw new Error('unavailable');
      setView(result.view);
      setValid(true);
      setConfirm(null);
      setChecked([]);
    } catch {
      if (current()) {
        setFailed(true);
        setValid(false);
      }
    } finally {
      flight.current = false;
      if (live.current) setBusy(false);
    }
  };
  useEffect(() => {
    live.current = true;
    void load();
    return () => {
      live.current = false;
    };
    // One record manager per keyed opening; never discard an acknowledgement on a parent render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const change = async (action: 'compact' | 'abandon' | 'clear', value?: string | string[]) => {
    if (flight.current || !view || !valid || !host.changeProjectCreationHistory) return;
    flight.current = true;
    setBusy(true);
    let reload = false;
    try {
      const result = await host.changeProjectCreationHistory(view.reviewId, action, value);
      if (!current()) return;
      setValid(false);
      setConfirm(null);
      if (result.status !== 'updated') throw new Error('unconfirmed');
      reload = true;
      showToast(t(locale, 'app.creationHistory.updated'), 'success');
    } catch {
      if (current()) {
        setConfirm(null);
        setFailed(true);
        setValid(false);
        showToast(t(locale, 'app.creationHistory.unconfirmed'), 'error');
      }
    } finally {
      flight.current = false;
      if (live.current) setBusy(false);
    }
    if (reload && current()) await load();
  };
  const recover = async (key: string) => {
    if (flight.current || !view || !valid || !host.recoverProjectCreation) return;
    flight.current = true;
    setBusy(true);
    try {
      const result = await host.recoverProjectCreation(view.reviewId, key);
      if (!current() || result.status === 'cancelled') return;
      if (result.status !== 'granted') throw new Error('unavailable');
      setRecovery(result);
    } catch {
      if (current()) {
        setValid(false);
        setFailed(true);
        showToast(t(locale, 'app.creationHistory.locationFailed'), 'error');
      }
    } finally {
      flight.current = false;
      if (live.current) setBusy(false);
    }
  };
  const unknown = view?.entries.filter((entry) => entry.state === 'unknown') ?? [];
  return {
    view,
    busy,
    failed,
    valid,
    confirm,
    checked,
    recovery,
    unknown,
    load,
    change,
    recover,
    setConfirm,
    entries: [...(view?.entries ?? [])].sort((a, b) => {
      const rank = { unresolved: 0, unknown: 1, terminal: 2 };
      return rank[a.state] - rank[b.state] || (b.terminalAt ?? 0) - (a.terminalAt ?? 0);
    }),
    beginClear: () => {
      setChecked([]);
      setConfirm('clear');
    },
    canClear: valid && !busy && !view?.entries.some((entry) => entry.state === 'unresolved'),
    acknowledged: unknown.every((entry) => checked.includes(entry.key)),
    toggle: (key: string) =>
      setChecked((previous) =>
        previous.includes(key) ? previous.filter((value) => value !== key) : [...previous, key],
      ),
    returnFromRecovery: () => {
      setRecovery(null);
      void load();
    },
    unknownLabel: (index: number) =>
      tf(locale, 'app.creationHistory.unknownName', { index: index + 1 }),
  };
}
