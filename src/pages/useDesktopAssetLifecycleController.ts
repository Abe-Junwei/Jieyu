import { useEffect, useRef, useState } from 'react';
import { useBlocker } from 'react-router-dom';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import type { DesktopReadHost } from '../desktop/projectReadHost';
export type AssetLifecycleAction = 'delete' | 'restore' | 'purge' | 'reminder';
type Client = ReturnType<typeof createDesktopClient>;
type Preview = Awaited<ReturnType<Client['previewAssetDeletion']>>;
type Purge = Awaited<ReturnType<Client['previewAssetPurge']>>;
export function useDesktopAssetLifecycleController(
  host: DesktopReadHost,
  sessionId: string,
  assetId: string,
  action: AssetLifecycleAction,
  onClose: () => void,
) {
  const [preview, setPreview] = useState<Preview | null>(null),
    [purge, setPurge] = useState<Purge | null>(null);
  const [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false),
    [unknown, setUnknown] = useState(false);
  const [cleanupUnknown, setCleanupUnknown] = useState(false);
  const live = useRef(false),
    pending = useRef(false);
  const attempt = useRef<{
    operationId: string;
    payload: Parameters<Client['deleteProjectAsset']>[1];
  } | null>(null);
  const client = createDesktopClient({ desktopCall: host.desktopCall });
  const current = () => live.current && readOpenProjectSession() === sessionId;
  const load = async () => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const next = await client.previewAssetDeletion(sessionId, assetId);
      const detail = action === 'purge' ? await client.previewAssetPurge(sessionId, assetId) : null;
      if (current()) {
        setPreview(next);
        setPurge(detail);
      }
    } catch {
      if (current()) setFailed(true);
    } finally {
      pending.current = false;
      if (live.current) setBusy(false);
    }
  };
  useEffect(() => {
    live.current = true;
    void load();
    return () => {
      live.current = false;
    };
    // Keyed by asset/action; a confirmed receipt retains its exact operation identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useBlocker(busy || unknown);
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
  const complete = async (result: unknown) => {
    if (
      action === 'purge' &&
      result &&
      typeof result === 'object' &&
      'state' in result &&
      result.state !== 'purged'
    ) {
      await emitDesktopDomainEvent({ type: 'project.metadataSaved', sessionId });
      if (!current()) return;
      setCleanupUnknown(result.state === 'unknown');
      setUnknown(false);
      setFailed(result.state === 'failed');
      return;
    }
    await emitDesktopDomainEvent({ type: 'project.metadataSaved', sessionId });
    if (current()) onClose();
  };
  const inspect = async () => {
    const saved = attempt.current;
    if (!saved) return;
    const result = await client.inspectAssetLifecycle(sessionId, {
      ...saved,
      kind: `assets.${action}`,
    });
    if (!current()) return;
    if (result.status === 'committed') await complete(result.result);
    else if (result.status === 'not-submitted') {
      setUnknown(false);
      setFailed(true);
      attempt.current = null;
    } else if (action === 'purge') {
      await emitDesktopDomainEvent({ type: 'project.metadataSaved', sessionId });
      if (!current()) return;
      setCleanupUnknown(true);
      setUnknown(false);
    } else setUnknown(true);
  };
  const save = async () => {
    if (!preview || pending.current || unknown || cleanupUnknown) return;
    const saved = {
      operationId: crypto.randomUUID(),
      payload: {
        assetId,
        assetExpectedRevision: preview.snapshot.asset.metadata_revision,
        assetExpectedGeneration: preview.snapshot.asset.lifecycle_generation,
      },
    };
    attempt.current = saved;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const write = {
        delete: client.deleteProjectAsset,
        restore: client.restoreProjectAsset,
        purge: client.purgeProjectAsset,
        reminder: client.showAssetReminder,
      }[action];
      const result = await write(sessionId, saved.payload, saved.operationId);
      if (current()) await complete(result);
    } catch {
      if (current()) {
        try {
          await inspect();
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
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      await inspect();
    } catch {
      if (current()) setUnknown(true);
    } finally {
      pending.current = false;
      if (live.current) setBusy(false);
    }
  };
  return {
    cleanupUnknown,
    preview,
    purge,
    busy,
    failed,
    unknown,
    load,
    save,
    check,
    close: () => {
      if (!pending.current && !unknown) onClose();
    },
  };
}
