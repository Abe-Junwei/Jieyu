import type { LayerDefaultRestore } from '../app/desktopProjectReadPageAccess';
import { useEffect, useRef, useState } from 'react';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type {
  CenterItem,
  CenterProject,
  CenterSnapshot,
  ProjectCenterRequest,
} from '../desktop/projectCenterTypes';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import {
  readOpenProjectSession,
  trackOpenedProjectSession,
  retargetOpenedProject,
} from '../desktop/openProjectSession';

export function useDesktopProjectCenterController(
  host: DesktopReadHost,
  onOpened: (id: string) => void,
  tool: 'recycle' | 'backups',
) {
  const [restoredItem, setRestoredItem] = useState<CenterItem | null>(null);
  const [snapshot, setSnapshot] = useState<CenterSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [operationFailed, setOperationFailed] = useState(false);
  const [filter, setFilter] = useState('');
  const [view, setView] = useState<'cards' | 'list'>('cards');
  const [confirm, setConfirm] = useState<{
    project: CenterProject;
    item: CenterItem;
    mode?: 'restore' | 'purge';
  } | null>(null);
  const [rejectedFolder, setRejectedFolder] = useState<string | null>(null);
  const [copy, setCopy] = useState<{ token: string; folder: string } | null>(null);
  const live = useRef(false);
  const pending = useRef(false);
  const load = async () => {
    const result = await host.projectCenter?.({ action: 'list' });
    if (!live.current) return;
    if (result?.status !== 'listed') throw new Error('center unavailable');
    setSnapshot(result.snapshot);
    setFilter((value) =>
      result.snapshot.projects.some((project) => project.key === value) ? value : '',
    );
    setCopy(result.snapshot.lastRestore ?? null);
    setFailed(false);
    return result.snapshot;
  };
  const run = async (input?: ProjectCenterRequest) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setOperationFailed(false);
    try {
      if (input) {
        const result = await host.projectCenter?.(input);
        if (!live.current) return;
        if (!result) throw new Error('center unavailable');
        if (result.status === 'opened') {
          const source = snapshot?.projects.find((p) => p.key === snapshot.lastRestore?.projectKey);
          if (copy && source)
            trackOpenedProjectSession({
              projectId: source.projectId,
              absolutePath: copy.folder,
              displayTitle: source.title,
              lastOpenedAt: new Date().toISOString(),
              restoredFrom: source.location,
            });
          onOpened(result.sessionId);
          return;
        }
        if (result.status === 'rejected') {
          setRejectedFolder(result.folder);
          return;
        }
        if (result.status === 'cancelled') return;
        setRejectedFolder(null);
        if (result.status === 'restored') setCopy(result);
        if (result.status === 'done' && input.action === 'restore-item')
          setRestoredItem(confirm?.item ?? null);
        if (result.status === 'done' && result.relocatedFrom && result.relocatedTo)
          retargetOpenedProject(result.relocatedFrom, result.relocatedTo);
        if (result.status === 'done' && result.affectedSessionId)
          await emitDesktopDomainEvent({
            type: 'project.contentsChanged',
            sessionId: result.affectedSessionId,
          });
        setConfirm(null);
      }
      await load();
    } catch {
      if (live.current) {
        if (input) {
          setOperationFailed(true);
          setConfirm(null);
          const fresh = await load().catch(() => {
            setFailed(true);
            return undefined;
          });
          if (
            input.action === 'purge-item' &&
            input.kind === 'asset' &&
            fresh?.projects
              .find((p) => p.key === input.projectKey)
              ?.deleted.some(
                (item) => item.kind === 'asset' && item.id === input.id && item.cleanupUnknown,
              )
          )
            setOperationFailed(false);
        } else setFailed(true);
      }
    } finally {
      pending.current = false;
      if (live.current) setBusy(false);
    }
  };
  useEffect(() => {
    live.current = true;
    void run();
    return () => {
      live.current = false;
    };
    // The keyed center owns its requests; a project switch routes away.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host, tool]);
  const projects = snapshot?.projects ?? [];
  const selected = filter ? projects.filter((p) => p.key === filter) : projects;
  const items = selected.flatMap((project) =>
    (tool === 'recycle' ? project.deleted : project.backups).map((item) => ({ project, item })),
  );
  if (tool === 'backups')
    items.sort((a, b) => (b.item.createdAt ?? '').localeCompare(a.item.createdAt ?? ''));
  return {
    snapshot,
    rejectedFolder,
    restoredItem,
    busy,
    failed,
    operationFailed,
    projects,
    selected,
    items,
    view,
    setView,
    filter,
    setFilter,
    confirm,
    setConfirm: (value: typeof confirm) => {
      setRejectedFolder(null);
      setConfirm(value);
    },
    copy,
    reload: () => void run(),
    restore: (defaultConflict?: LayerDefaultRestore) => {
      if (!confirm) return;
      if (
        confirm.mode === 'purge' &&
        (confirm.item.kind === 'asset' || confirm.item.kind === 'manuscript')
      ) {
        if (!confirm.item.version) return;
        void run({
          action: 'purge-item',
          version: confirm.item.version,
          projectKey: confirm.project.key,
          kind: confirm.item.kind,
          id: confirm.item.id,
        });
        return;
      }
      void run(
        confirm.item.kind === 'backup'
          ? {
              action: 'restore-backup',
              projectKey: confirm.project.key,
              backupId: confirm.item.id,
            }
          : {
              action: 'restore-item',
              projectKey: confirm.project.key,
              kind: confirm.item.kind,
              id: confirm.item.id,
              ...(defaultConflict ? { defaultConflict } : {}),
            },
      );
    },
    relocate: (projectKey: string) => void run({ action: 'relocate', projectKey }),
    openCopy: () => {
      if (copy)
        void run({
          action: 'open-restored',
          token: copy.token,
          expectedSessionId: readOpenProjectSession(),
        });
    },
  };
}
