import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useBlocker } from 'react-router-dom';
import {
  createDesktopClient,
  type AssetCatalogItem,
  type ProjectAssetLinkRow,
} from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { desktopQueryKeys } from '../desktop/desktopQueryKeys';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import { useToast } from '../contexts/ToastContext';
import { t, useLocale } from '../i18n';
import { associationAttempt, type AssociationAttempt } from './desktopAssetAssociationDraft';

export function useDesktopManuscriptAttachmentsController(
  host: DesktopReadHost,
  sessionId: string,
  manuscriptId: string,
  onClose: () => void,
) {
  const locale = useLocale();
  const { showToast } = useToast();
  const client = createDesktopClient({ desktopCall: host.desktopCall });
  const attachments = useQuery({
    queryKey: [...desktopQueryKeys.assets(sessionId), 'manuscript', manuscriptId],
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    queryFn: () => client.readManuscriptAttachments(sessionId, manuscriptId),
  });
  const [mode, setMode] = useState<'list' | 'add' | 'remove'>('list');
  const [selected, setSelected] = useState<AssetCatalogItem | null>(null);
  const [removing, setRemoving] = useState<ProjectAssetLinkRow | null>(null);
  const [busy, setBusy] = useState(false),
    [unknown, setUnknown] = useState(false);
  const [failed, setFailed] = useState(false);
  const live = useRef(false),
    pending = useRef(false);
  const attempt = useRef<AssociationAttempt | null>(null);
  const current = () => live.current && readOpenProjectSession() === sessionId;
  const blocker = useBlocker(busy || unknown);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (busy || unknown) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', unload);
    const stop = host.onTextClose?.((token) =>
      host.reportTextClose?.(busy || unknown ? 'stay' : 'saved', token),
    );
    return () => {
      window.removeEventListener('beforeunload', unload);
      stop?.();
    };
  }, [host, busy, unknown]);
  useEffect(() => {
    if (blocker.state === 'blocked' && !busy && !unknown) blocker.reset();
  }, [blocker, busy, unknown]);
  const complete = async (saved: AssociationAttempt) => {
    const refreshed = await emitDesktopDomainEvent({ type: 'project.metadataSaved', sessionId });
    if (!current()) return;
    await attachments.refetch();
    if (!current()) return;
    attempt.current = null;
    setUnknown(false);
    setFailed(false);
    setMode('list');
    setSelected(null);
    setRemoving(null);
    showToast(
      t(
        locale,
        refreshed
          ? saved.method === 'assets.unlink'
            ? 'app.attachments.removed'
            : 'app.attachments.added'
          : 'app.workspace.refreshAfterWrite',
      ),
      refreshed ? 'success' : 'warning',
      refreshed ? undefined : 0,
    );
  };
  const inspect = async (saved: AssociationAttempt) => {
    const receipt = await client.inspectAssetEdit(sessionId, {
      operationId: saved.operationId,
      kind: saved.kind,
      payload: saved.payload,
    });
    if (!current()) return;
    if (receipt.status === 'committed') await complete(saved);
    else if (receipt.status === 'not-submitted') {
      setUnknown(false);
      setFailed(true);
      attempt.current = null;
      setSelected(null);
      setRemoving(null);
      setMode(saved.method === 'assets.unlink' ? 'list' : 'add');
      await attachments.refetch();
    } else setUnknown(true);
  };
  const save = async () => {
    if (!selected || pending.current || unknown) return;
    const saved = associationAttempt(
      { asset: selected.asset, links: removing ? [removing] : [] },
      removing ? { kind: 'unlink', linkId: removing.id } : { kind: 'create' },
      { kind: 'manuscript', id: manuscriptId },
      '',
      '',
    );
    attempt.current = saved;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    try {
      if (saved.method === 'assets.link')
        await client.linkProjectAsset(sessionId, saved.payload, saved.operationId);
      else if (saved.method === 'assets.unlink')
        await client.unlinkProjectAsset(sessionId, saved.payload, saved.operationId);
      if (current()) await complete(saved);
    } catch {
      if (current()) {
        try {
          await inspect(saved);
        } catch {
          if (current()) setUnknown(true);
        }
      }
    } finally {
      pending.current = false;
      if (live.current) setBusy(false);
    }
  };
  const check = async () => {
    const saved = attempt.current;
    if (!saved || pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      await inspect(saved);
    } catch {
      if (current()) setUnknown(true);
    } finally {
      pending.current = false;
      if (live.current) setBusy(false);
    }
  };
  return {
    attachments,
    mode,
    selected,
    busy,
    unknown,
    failed,
    save,
    check,
    select: setSelected,
    add: () => {
      setMode('add');
      setSelected(null);
      setRemoving(null);
      setFailed(false);
    },
    remove: (item: AssetCatalogItem, link: ProjectAssetLinkRow) => {
      setSelected(item);
      setRemoving(link);
      setMode('remove');
      setFailed(false);
    },
    close: () => {
      if (pending.current || unknown) return;
      if (mode === 'list') onClose();
      else {
        setMode('list');
        setSelected(null);
        setRemoving(null);
        setFailed(false);
      }
    },
    imported: () => {
      setMode('list');
      void attachments.refetch();
    },
  };
}
