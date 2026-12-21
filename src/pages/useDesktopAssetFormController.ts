import { materialFailure } from './materialDraft';
import type { MaterialEdit } from '../app/desktopProjectReadPageAccess';
import { captureDraft, parseCapture } from './desktopCaptureDraft';
import { featureFlags } from '../ai/config/featureFlags';
import { useEffect, useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext';
import { t, useLocale } from '../i18n';
import { useBlocker } from 'react-router-dom';
import { createDesktopClient, type AssetSnapshot } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import { assetInformation } from './desktopAssetDisplay';
import {
  initialAssetInformation,
  buildAssetFormAttempt,
  type AssetFormAttempt,
  type AssetFormSource,
} from './desktopAssetFormDraft';
type AssetDetails = Awaited<ReturnType<ReturnType<typeof createDesktopClient>['getProjectAsset']>>;
export type { AssetFormSource } from './desktopAssetFormDraft';
export function useDesktopAssetFormController(
  host: DesktopReadHost,
  sessionId: string,
  source: AssetFormSource,
  onClose: () => void,
  onSaved?: (snapshot: AssetSnapshot) => void,
  returningToTranscript = false,
) {
  const locale = useLocale();
  const { showToast } = useToast();
  const initial = initialAssetInformation(source);
  const [material, setMaterial] = useState<MaterialEdit>();
  const [fields, setFields] = useState(initial);
  const [association, setAssociation] = useState(
    source.kind === 'import' ? (source.association ?? null) : null,
  );
  const [languages, setLanguages] = useState<NonNullable<AssetSnapshot['languages']>>([]);
  const [binding, setBinding] = useState<{ from: string; to: string } | null>(null);
  const captureEnabled = featureFlags.desktopFieldworkPanelsEnabled && source.kind === 'edit';
  const [capture, setCapture] = useState(() => captureDraft(null));
  const [baseline, setBaseline] = useState(initial);
  const [snapshot, setSnapshot] = useState<AssetDetails | null>(null);
  const [reuse, setReuse] = useState<string | null>(
    source.kind === 'import' ? (source.candidate.duplicates[0]?.id ?? null) : null,
  );
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [conflict, setConflict] = useState<AssetDetails | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [validationAttempt, setValidationAttempt] = useState(0);
  const live = useRef(false),
    pending = useRef(false),
    keepCandidate = useRef(false);
  const attempt = useRef<AssetFormAttempt | null>(null);
  const client = createDesktopClient({ desktopCall: host.desktopCall });
  const current = () => live.current && readOpenProjectSession() === sessionId;
  const adopt = (value: AssetDetails) => {
    const next = assetInformation(value.asset);
    setSnapshot(value);
    setMaterial(undefined);
    setBinding(null);
    setLanguages(value.languages ?? []);
    setCapture(captureDraft(value.capture));
    setFields(next);
    setBaseline(next);
    setConflict(null);
    setFailed(undefined);
  };
  const load = async () => {
    if (source.kind === 'import' || pending.current) return;
    pending.current = true;
    setBusy(true);
    setLoadFailed(false);
    try {
      const value = await client.getProjectAsset(sessionId, source.assetId);
      if (current()) adopt(value);
    } catch {
      if (current()) setLoadFailed(true);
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
      // StrictMode replays setup/cleanup before the component really leaves.
      queueMicrotask(() => {
        if (!live.current && source.kind !== 'edit' && !keepCandidate.current)
          void client.cancelAssetImport(sessionId, source.candidate.candidateId).catch(() => {
            /* Session cleanup removes stale candidates. */
          });
      });
    };
    // Keyed by session and candidate/asset; refresh never replaces an unsaved draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const languageChanged =
    captureEnabled && JSON.stringify(languages) !== JSON.stringify(snapshot?.languages ?? []);
  const captureChanged =
    captureEnabled && JSON.stringify(capture) !== JSON.stringify(captureDraft(snapshot?.capture));
  const dirty =
    !!material ||
    languageChanged ||
    captureChanged ||
    source.kind !== 'edit' ||
    JSON.stringify(fields) !== JSON.stringify(baseline);
  const blocker = useBlocker(dirty || busy || unknown);
  useEffect(() => {
    if (blocker.state === 'blocked' && !unknown && !busy) setLeaving(true);
  }, [blocker.state, unknown, busy]);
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
        if (!unknown && !busy) setLeaving(true);
        host.reportTextClose?.('stay', token);
      } else host.reportTextClose?.('saved', token);
    });
    return () => {
      window.removeEventListener('beforeunload', unload);
      stop?.();
    };
  }, [host, dirty, busy, unknown]);
  const complete = async (result: unknown) => {
    const refreshed = await emitDesktopDomainEvent({ type: 'project.metadataSaved', sessionId });
    if (!current()) return;
    if (onSaved && source.kind === 'import') onSaved(result as AssetSnapshot);
    onClose();
    if (blocker.state === 'blocked') blocker.proceed();
    // Embedded pickers present the committed record themselves; a global toast can cover their next action.
    if ((onSaved && source.kind === 'import') || (returningToTranscript && refreshed)) return;
    const saved = attempt.current;
    const successKey =
      saved?.kind === 'assets.reconnect'
        ? 'app.assets.reconnected'
        : saved?.kind === 'assets.import' && saved.payload.choice.kind === 'reuse'
          ? 'app.assets.reused'
          : 'app.metadata.saved';
    showToast(
      t(locale, refreshed ? successKey : 'app.workspace.refreshAfterWrite'),
      refreshed ? 'success' : 'warning',
      undefined,
      refreshed ? 'asset-form-success' : undefined,
    );
  };
  const inspect = async (saved: AssetFormAttempt, error?: unknown) => {
    const result = await client.inspectAssetEdit(sessionId, {
      ...saved,
      kind: saved.kind === 'assets.reconnect' ? 'assets.import' : saved.kind,
    });
    if (!current()) return;
    if (result.status === 'committed') await complete(result.result);
    else if (result.status === 'not-submitted') {
      keepCandidate.current = false;
      setUnknown(false);
      attempt.current = null;
      setFailed(materialFailure(locale, error, 'app.assets.saveFailed'));
      if (source.kind === 'edit' && snapshot) {
        // The receipt already proves no write; a failed advisory refresh cannot make it unknown.
        const latest = await client.getProjectAsset(sessionId, source.assetId).catch(() => null);
        if (
          current() &&
          latest !== null &&
          (latest.asset.metadata_revision !== snapshot.asset.metadata_revision ||
            latest.asset.lifecycle_generation !== snapshot.asset.lifecycle_generation)
        )
          setConflict(latest);
      }
    } else setUnknown(true);
  };
  const save = async () => {
    if (binding) return;
    if (pending.current || unknown || conflict || (source.kind !== 'import' && !snapshot)) return;
    if (source.kind !== 'reconnect' && !reuse && !fields.displayName.trim()) {
      setValidationAttempt((value) => value + 1);
      setLeaving(false);
      return;
    }
    if (!dirty) {
      onClose();
      return;
    }
    const parsed = captureChanged ? parseCapture(capture) : null;
    if (parsed && 'error' in parsed) {
      setValidationAttempt((value) => value + 1);
      setLeaving(false);
      return;
    }
    const saved = buildAssetFormAttempt(
      source.kind === 'import' ? { ...source, association } : source,
      snapshot,
      fields,
      reuse,
    );
    if (material && saved.kind === 'assets.patch') saved.payload.patch.material = material;
    if (languageChanged && saved.kind === 'assets.patch') saved.payload.patch.languages = languages;
    if (parsed && saved.kind === 'assets.patch') Object.assign(saved.payload.patch, parsed.patch);
    attempt.current = saved;
    keepCandidate.current = true;
    pending.current = true;
    setBusy(true);
    setFailed(undefined);
    setLeaving(false);
    try {
      const result =
        saved.kind === 'assets.import'
          ? await client.importProjectAsset(sessionId, saved.payload, saved.operationId)
          : saved.kind === 'assets.reconnect'
            ? await client.reconnectProjectAsset(sessionId, saved.payload, saved.operationId)
            : await client.patchProjectAsset(sessionId, saved.payload, saved.operationId);
      if (current()) await complete(result);
    } catch (error) {
      if (current()) {
        try {
          await inspect(saved, error);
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
    if (pending.current || !attempt.current) return;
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
    fields,
    material,
    setMaterial,
    captureEnabled,
    binding,
    setBinding,
    languages,
    setLanguages,
    capture,
    setCapture,
    setFields,
    association,
    setAssociation,
    snapshot,
    reuse,
    setReuse,
    busy,
    failed,
    loadFailed,
    unknown,
    conflict,
    leaving,
    invalid: validationAttempt > 0,
    validationAttempt,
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
    useLatest: () => {
      if (conflict) adopt(conflict);
    },
  };
}
