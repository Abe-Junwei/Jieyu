import { useEffect, useRef, useState } from 'react';
import { useBlocker } from 'react-router-dom';
import {
  createDesktopClient,
  type AssetTargetView,
  type readAssetUses,
} from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import { useToast } from '../contexts/ToastContext';
import { t, useLocale } from '../i18n';
import {
  associationAttempt,
  sameAssetTarget,
  type AssociationAttempt,
  type AssociationSource,
} from './desktopAssetAssociationDraft';
type Uses = ReturnType<typeof readAssetUses>;
export function useDesktopAssetAssociationController(
  host: DesktopReadHost,
  sessionId: string,
  assetId: string,
  source: AssociationSource,
  onClose: () => void,
  selectedTarget: boolean,
) {
  const locale = useLocale(),
    { showToast } = useToast();
  const [uses, setUses] = useState<Uses | null>(null);
  const [purpose, setPurpose] = useState(''),
    [restriction, setRestriction] = useState('');
  const [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false);
  const [unknown, setUnknown] = useState(false),
    [conflict, setConflict] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const live = useRef(false),
    pending = useRef(false);
  const attempt = useRef<AssociationAttempt | null>(null);
  const client = createDesktopClient({ desktopCall: host.desktopCall });
  const current = () => live.current && readOpenProjectSession() === sessionId;
  const link =
    source.kind === 'create' ? null : uses?.snapshot.links.find((row) => row.id === source.linkId);
  const load = async () => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const next = await client.readAssetUses(sessionId, assetId);
      if (!current()) return;
      setUses(next);
      setConflict(false);
      const row =
        source.kind === 'create'
          ? null
          : next.snapshot.links.find((item) => item.id === source.linkId);
      setPurpose(row?.purpose_note ?? '');
      setRestriction(row?.additional_restriction ?? '');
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
    // Each editor is keyed by session, asset and link; refresh never replaces a draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const dirty =
    (source.kind === 'create' && (selectedTarget || purpose !== '' || restriction !== '')) ||
    (source.kind === 'edit' &&
      (purpose !== (link?.purpose_note ?? '') ||
        restriction !== (link?.additional_restriction ?? '')));
  const blocker = useBlocker(dirty || busy || unknown);
  useEffect(() => {
    if (blocker.state === 'blocked' && !busy && !unknown) setLeaving(true);
  }, [blocker.state, busy, unknown]);
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (dirty || busy || unknown) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', unload);
    const stop = host.onTextClose?.((token) => {
      if (dirty || busy || unknown) {
        if (!busy && !unknown) setLeaving(true);
        host.reportTextClose?.('stay', token);
      } else host.reportTextClose?.('saved', token);
    });
    return () => {
      window.removeEventListener('beforeunload', unload);
      stop?.();
    };
  }, [host, dirty, busy, unknown]);
  const complete = async () => {
    const refreshed = await emitDesktopDomainEvent({ type: 'project.metadataSaved', sessionId });
    if (!current()) return;
    onClose();
    if (blocker.state === 'blocked') blocker.proceed();
    showToast(
      t(locale, refreshed ? 'app.assets.associationSaved' : 'app.workspace.refreshAfterWrite'),
      refreshed ? 'success' : 'warning',
      refreshed ? undefined : 0,
    );
  };
  const inspect = async (saved: AssociationAttempt) => {
    const result = await client.inspectAssetEdit(sessionId, {
      operationId: saved.operationId,
      kind: saved.kind,
      payload: saved.payload,
    });
    if (!current()) return;
    if (result.status === 'committed') await complete();
    else if (result.status === 'not-submitted') {
      setUnknown(false);
      setFailed(true);
      attempt.current = null;
      // The receipt already proves no write; a failed advisory refresh cannot make it unknown.
      const latest = await client.getProjectAsset(sessionId, assetId).catch(() => null);
      if (
        current() &&
        latest !== null &&
        latest.asset.metadata_revision !== uses?.snapshot.asset.metadata_revision
      )
        setConflict(true);
    } else setUnknown(true);
  };
  const save = async (target: AssetTargetView | null) => {
    if (!uses || pending.current || unknown || conflict || (source.kind !== 'create' && !link))
      return;
    if (
      source.kind === 'create' &&
      (!target || uses.snapshot.links.some((row) => sameAssetTarget(row, target.target)))
    )
      return;
    if (source.kind === 'edit' && !dirty) {
      onClose();
      return;
    }
    const saved = associationAttempt(
      uses.snapshot,
      source,
      target?.target ?? null,
      purpose,
      restriction,
    );
    attempt.current = saved;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    setLeaving(false);
    try {
      if (saved.method === 'assets.link')
        await client.linkProjectAsset(sessionId, saved.payload, saved.operationId);
      else if (saved.method === 'assets.linkPatch')
        await client.patchProjectAssetLink(sessionId, saved.payload, saved.operationId);
      else await client.unlinkProjectAsset(sessionId, saved.payload, saved.operationId);
      if (current()) await complete();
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
    if (!attempt.current || pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      await inspect(attempt.current);
    } catch {
      if (current()) setUnknown(true);
    } finally {
      pending.current = false;
      if (live.current) setBusy(false);
    }
  };
  return {
    uses,
    link,
    purpose,
    setPurpose,
    restriction,
    setRestriction,
    busy,
    failed,
    unknown,
    conflict,
    leaving,
    load,
    save,
    check,
    close: () => {
      if (!pending.current && !unknown) {
        if (dirty) setLeaving(true);
        else onClose();
      }
    },
    stay: () => {
      if (!pending.current && !unknown) {
        setLeaving(false);
        if (blocker.state === 'blocked') blocker.reset();
      }
    },
    discard: () => {
      if (!pending.current && !unknown) {
        onClose();
        if (blocker.state === 'blocked') blocker.proceed();
      }
    },
  };
}
