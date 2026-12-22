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
import { trackOpenedProjectSession, retargetOpenedProject } from '../desktop/openProjectSession';

export function useDesktopProjectCenterController(
  host: DesktopReadHost,
  onOpened: (id: string) => void,
  tool: 'recycle' | 'backups',
) {
  const [restoredItem, setRestoredItem] = useState<CenterItem | null>(null);
  const [snapshot, setSnapshot] = useState<CenterSnapshot | null>(null);
  const [phase, setPhase] = useState<'loading' | 'submitting' | null>(null);
  const [failed, setFailed] = useState(false);
  const [operationError, setOperationError] = useState<'open' | 'unknown' | null>(null);
  const [filter, setFilter] = useState('');
  const [view, setView] = useState<'cards' | 'list'>(tool === 'backups' ? 'list' : 'cards');
  const [confirm, setConfirm] = useState<{
    project: CenterProject;
    item: CenterItem;
    mode?: 'restore' | 'purge';
  } | null>(null);
  const [rejectedFolder, setRejectedFolder] = useState<string | null>(null);
  const [copy, setCopy] = useState<{
    token: string;
    folder: string;
    project: CenterProject | undefined;
    item: CenterItem | undefined;
  } | null>(null);
  const request = useRef({ live: false, pending: false });
  const load = async (scope: typeof request.current) => {
    setPhase('loading');
    const result = await host.projectCenter?.({ action: 'list', scope: tool });
    if (!scope.live) return;
    if (result?.status !== 'listed') throw new Error('center unavailable');
    setSnapshot(result.snapshot);
    setFilter((value) =>
      result.snapshot.projects.some((project) => project.key === value) ? value : '',
    );
    const restored = result.snapshot.lastRestore;
    const project = result.snapshot.projects.find((p) => p.key === restored?.projectKey);
    setCopy(
      restored
        ? {
            token: restored.token,
            folder: restored.folder,
            project,
            item: project?.backups.find((b) => b.id === restored.backupId),
          }
        : null,
    );
    setFailed(false);
    return result.snapshot;
  };
  const run = async (input?: ProjectCenterRequest) => {
    const scope = request.current;
    if (!scope.live || scope.pending) return;
    scope.pending = true;
    if (input) setPhase('submitting');
    setOperationError(null);
    let committed = false;
    try {
      if (input) {
        const result = await host.projectCenter?.(input);
        if (!scope.live) return;
        if (!result) throw new Error('center unavailable');
        if (result.status === 'opened') {
          const source = copy?.project;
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
        // Keep the identity and label bound to this grant even if refreshing the list fails.
        if (result.status === 'restored')
          setCopy({
            token: result.token,
            folder: result.folder,
            project: confirm?.project,
            item: confirm?.item,
          });
        if (result.status === 'done' && input.action === 'restore-item')
          setRestoredItem(confirm?.item ?? null);
        if (result.status === 'done' && result.relocatedFrom && result.relocatedTo)
          retargetOpenedProject(result.relocatedFrom, result.relocatedTo);
        if (result.status === 'done' && result.affectedSessionId)
          await emitDesktopDomainEvent({
            type: 'project.contentsChanged',
            sessionId: result.affectedSessionId,
          });
        if (!scope.live) return;
        setConfirm(null);
        committed = true;
      }
      await load(scope);
    } catch {
      if (scope.live) {
        if (input?.action === 'open-restored') {
          setOperationError('open');
        } else if (input && !committed) {
          setOperationError('unknown');
          setConfirm(null);
          const fresh = await load(scope).catch(() => {
            if (scope.live) setFailed(true);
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
            setOperationError(null);
        } else setFailed(true);
      }
    } finally {
      scope.pending = false;
      if (scope.live) setPhase(null);
    }
  };
  useEffect(() => {
    const scope = { live: true, pending: false };
    request.current = scope;
    void run();
    return () => {
      scope.live = false;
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
    items.sort(
      (a, b) =>
        (Date.parse(b.item.createdAt ?? '') || 0) - (Date.parse(a.item.createdAt ?? '') || 0),
    );
  return {
    snapshot,
    rejectedFolder,
    restoredItem,
    busy: phase !== null,
    submitting: phase === 'submitting',
    failed,
    operationFailed: operationError === 'unknown',
    openFailed: operationError === 'open',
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
    openCopy: (token: string, expectedSessionId: string | null) => {
      if (request.current.live && copy?.token === token)
        void run({
          action: 'open-restored',
          token: copy.token,
          expectedSessionId,
        });
    },
  };
}
