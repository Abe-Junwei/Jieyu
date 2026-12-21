import { useCallback, useEffect, useRef, useState } from 'react';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { RecentProject } from '../desktop/skeleton/recentProjects';
import { readOpenProjectSession, retargetOpenedProject } from '../desktop/openProjectSession';
import { useDesktopFormToast } from '../hooks/desktop/useDesktopFormToast';
import { t, useLocale, type DictKey } from '../i18n';

function failureKey(reason: string): DictKey {
  if (/missing|ENOENT/.test(reason)) return 'app.dashboard.missing';
  if (reason.includes('busy')) return 'app.dashboard.busy';
  if (reason.includes('identity')) return 'app.dashboard.identity';
  if (/incompatible|not a Jieyu/.test(reason)) return 'app.dashboard.incompatible';
  return 'app.dashboard.failed';
}

function entryKey(entry: RecentProject): string {
  return `${entry.projectId}\0${entry.absolutePath}`;
}

export function useDesktopRecentProjectsController(
  host: DesktopReadHost,
  onOpened: (id: string) => void | Promise<void>,
  startup = true,
) {
  const locale = useLocale();
  const { showToast, clearToast } = useDesktopFormToast();
  const [entries, setEntries] = useState<RecentProject[]>([]);
  const [release, setRelease] = useState<{
    id: string;
    phase: 'releaseFailed' | 'closeUnknown';
  } | null>(null);
  const [busy, setBusy] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [failures, setFailures] = useState<Record<string, DictKey>>({});
  const live = useRef(false);
  const pending = useRef(false);
  const epoch = useRef(0);
  const notify = useCallback(
    (key: DictKey, variant: 'warning' | 'error' | 'success' = 'error') =>
      showToast(t(locale, key), variant),
    [locale, showToast],
  );

  const load = useCallback(async () => {
    const seen = epoch.current;
    try {
      const result = await host.listRecentProjects?.();
      if (!live.current || epoch.current !== seen) return;
      if (result?.status === 'ok') {
        setEntries(result.entries);
        setUnavailable(false);
        return result.entries;
      } else setUnavailable(true);
    } catch {
      if (live.current && epoch.current === seen) setUnavailable(true);
    }
    return undefined;
  }, [host]);

  const adopt = useCallback(
    async (result: { sessionId: string; recentProjectsUnavailable?: true }) => {
      if (result.recentProjectsUnavailable) notify('app.dashboard.preferencesWarning', 'warning');
      await onOpened(result.sessionId);
    },
    [notify, onOpened],
  );

  useEffect(() => {
    live.current = true;
    clearToast();
    const seen = ++epoch.current;
    pending.current = true;
    setBusy(true);
    void (async () => {
      if (!startup) {
        await load();
        return;
      }
      let reason: string | undefined;
      let failedEntry: { projectId?: string; absolutePath?: string } | undefined;
      try {
        const startup = await host.restoreStartupProject?.();
        if (!live.current || epoch.current !== seen) return;
        if (startup?.status === 'release-pending') {
          setRelease({ id: startup.sessionId, phase: 'releaseFailed' });
          return;
        }
        setRelease(null);
        if (startup?.status === 'opened') {
          await adopt(startup);
          return;
        }
        if (startup?.status === 'skipped' && startup.sessionId) {
          await adopt({ sessionId: startup.sessionId });
          return;
        }
        if (startup?.status === 'failed') {
          reason = startup.reason;
          failedEntry = startup;
        }
      } catch {
        reason = 'open-failed';
      }
      if (!live.current || epoch.current !== seen) return;
      const list = await load();
      if (!live.current || epoch.current !== seen) return;
      if (reason !== undefined) {
        notify(failureKey(reason));
        const target = list?.find(
          (row) =>
            row.projectId === failedEntry?.projectId &&
            row.absolutePath === failedEntry?.absolutePath,
        );
        if (target) setFailures({ [entryKey(target)]: failureKey(reason) });
      }
    })().finally(() => {
      if (live.current && epoch.current === seen) {
        pending.current = false;
        setBusy(false);
      }
    });
    return () => {
      live.current = false;
      epoch.current += 1;
    };
  }, [host, load, adopt, notify, startup, clearToast]);

  const run = async (
    action: (isCurrent: () => boolean) => Promise<unknown>,
    entry?: RecentProject,
    reportError: (key: DictKey) => void = notify,
  ) => {
    if (pending.current) return false;
    clearToast();
    const seen = epoch.current;
    pending.current = true;
    setBusy(true);
    try {
      await action(() => live.current && epoch.current === seen);
      return live.current && epoch.current === seen;
    } catch (error) {
      if (live.current && epoch.current === seen) {
        const key = failureKey(error instanceof Error ? error.message : '');
        if (entry) setFailures((previous) => ({ ...previous, [entryKey(entry)]: key }));
        reportError(key);
        await load();
      }
      return false;
    } finally {
      if (live.current && epoch.current === seen) {
        pending.current = false;
        setBusy(false);
      }
    }
  };

  return {
    entries,
    busy,
    release,
    retryRelease: () =>
      run(async (isCurrent) => {
        if (!release) return;
        const { id, phase } = release;
        try {
          const result =
            phase === 'closeUnknown'
              ? await host.inspectProjectClose?.(id)
              : await host.closeProjectSession?.(id, false);
          if (!isCurrent()) return;
          if (result?.state === 'closed' || result?.state === 'stale') {
            setRelease(null);
            await load();
          } else {
            setRelease({
              id,
              phase: result?.state === 'partial' ? 'releaseFailed' : 'closeUnknown',
            });
          }
        } catch {
          if (isCurrent()) setRelease({ id, phase: 'closeUnknown' });
        }
      }),
    unavailable,
    failure: (entry: RecentProject) => failures[entryKey(entry)],
    refreshList: load,
    reload: () => run(load),
    choose: () =>
      run(async (isCurrent) => {
        if (!host.chooseExistingProject) throw new Error('unavailable');
        const result = await host.chooseExistingProject(readOpenProjectSession());
        if (isCurrent() && 'sessionId' in result) await adopt(result);
      }),
    openExchange: host.openDesktopExchangeCopy
      ? () =>
          run(async (isCurrent) => {
            const result = await host.openDesktopExchangeCopy!();
            if (isCurrent() && 'sessionId' in result) await adopt(result);
          })
      : undefined,
    open: (entry: RecentProject, afterOpen?: (id: string) => void) =>
      run(async (isCurrent) => {
        if (!host.openRecentProject) throw new Error('unavailable');
        const result = await host.openRecentProject(
          entry.projectId,
          entry.absolutePath,
          readOpenProjectSession(),
        );
        if (isCurrent()) {
          afterOpen?.(result.sessionId);
          await adopt(result);
        }
      }, entry),
    relocate: (entry: RecentProject) =>
      run(async (isCurrent) => {
        if (!host.relocateRecentProject) throw new Error('unavailable');
        const result = await host.relocateRecentProject(entry.projectId, entry.absolutePath);
        if (!isCurrent() || result.status === 'cancelled') return;
        if (result.status !== 'ok') throw new Error('unavailable');
        const moved = result.entries.find(
          (row) =>
            row.projectId === entry.projectId &&
            !entries.some((old) => old.absolutePath === row.absolutePath),
        );
        if (moved) retargetOpenedProject(entry.absolutePath, moved.absolutePath);
        setEntries(result.entries);
        setFailures((previous) => {
          const next = { ...previous };
          delete next[entryKey(entry)];
          return next;
        });
      }, entry),
    remove: (entry: RecentProject, reportError: (key: DictKey) => void) =>
      run(
        async (isCurrent) => {
          if (!host.removeRecentProject) throw new Error('unavailable');
          const result = await host.removeRecentProject(entry.projectId, entry.absolutePath);
          if (!isCurrent()) return;
          if (result.status !== 'ok') throw new Error('unavailable');
          setEntries(result.entries);
          notify('app.dashboard.removed', 'success');
        },
        undefined,
        reportError,
      ),
  };
}
