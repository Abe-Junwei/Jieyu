import { useImportNaming } from './useImportNaming';
import { useMaterialDraft } from './useMaterialDraft';
import { captureDraft } from './desktopCaptureDraft';
import { featureFlags } from '../ai/config/featureFlags';
import { useEffect, useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext';
import { t, useLocale } from '../i18n';
import { useBlocker } from 'react-router-dom';
import { EDIT_OUTCOME_UNKNOWN, createDesktopClient } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import { assetInformation } from './desktopAssetDisplay';
import {
  type OnAssetSaved,
  type AssetDetails,
  bindAssetFormUnload,
  completeAssetFormSave,
  inspectAssetFormAttempt,
  submitAssetFormAttempt,
} from './desktopAssetFormSubmit';
import {
  initialAssetInformation,
  prepareAssetFormSave,
  type AssetFormAttempt,
  type AssetFormSource,
} from './desktopAssetFormDraft';
import {
  importChoicePending,
  initialImportReuse,
  type ImportReuse,
} from './desktopAssetImportDraft';
export type { AssetFormSource } from './desktopAssetFormDraft';
export function useDesktopAssetFormController(
  host: DesktopReadHost,
  sessionId: string,
  source: AssetFormSource,
  onClose: () => void,
  onSaved?: OnAssetSaved,
  returningToTranscript = false,
) {
  const locale = useLocale();
  const { showToast } = useToast();
  const { resetMaterial, ...draft } = useMaterialDraft();
  const [fields, setFields] = useState(() => initialAssetInformation(source));
  const link = source.kind === 'import' ? source.association : null;
  const [association, setAssociation] = useState(link ?? null);
  const [languages, setLanguages] = useState<NonNullable<AssetDetails['languages']>>([]);
  const importFields =
    source.kind === 'import' &&
    (featureFlags.desktopAssetImportFieldsEnabled || source.namingSession !== undefined);
  const captureEnabled =
    (featureFlags.desktopFieldworkPanelsEnabled && source.kind === 'edit') || importFields;
  const [capture, setCapture] = useState(() => captureDraft(null));
  const [baseline, setBaseline] = useState(fields);
  const [snapshot, setSnapshot] = useState<AssetDetails | null>(null);
  const [reuse, setReuse] = useState<ImportReuse>(() => initialImportReuse(source, importFields));
  const naming = useImportNaming(host, sessionId, source, reuse === null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | { nameError: string }>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [conflict, setConflict] = useState<AssetDetails | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [validationAttempt, setValidationAttempt] = useState(0);
  const live = useRef(false),
    pending = useRef(false),
    keepCandidate = useRef(false);
  const attempt = useRef<AssetFormAttempt | null>(null);
  const client = createDesktopClient(
    { desktopCall: host.desktopCall },
    { reconcileAssetImports: !!naming },
  );
  const current = () => live.current && readOpenProjectSession() === sessionId;
  const adopt = (value: AssetDetails) => {
    const next = assetInformation(value.asset);
    setSnapshot(value);
    resetMaterial();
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
    source.kind === 'edit' &&
    captureEnabled &&
    JSON.stringify(languages) !== JSON.stringify(snapshot?.languages ?? []);
  const captureChanged =
    captureEnabled && JSON.stringify(capture) !== JSON.stringify(captureDraft(snapshot?.capture));
  const choicePending = importChoicePending(source, reuse);
  const dirty =
    !!draft.material ||
    languageChanged ||
    captureChanged ||
    source.kind !== 'edit' ||
    JSON.stringify(fields) !== JSON.stringify(baseline);
  const blocker = useBlocker(dirty || busy || unknown);
  useEffect(() => {
    if (blocker.state === 'blocked' && !unknown && !busy) setLeaving(true);
  }, [blocker.state, unknown, busy]);
  useEffect(
    () => bindAssetFormUnload(host, dirty, busy, unknown, setLeaving),
    [host, dirty, busy, unknown],
  );
  const complete = (result: unknown, continueImport = false) =>
    completeAssetFormSave({
      sessionId,
      source,
      result,
      saved: attempt.current,
      onSaved,
      continueImport,
      nextPreset: naming?.keep && reuse === null ? naming.presetId : '',
      onClose,
      proceed: blocker.state === 'blocked' ? () => blocker.proceed() : undefined,
      returningToTranscript,
      current,
      locale,
      showToast,
    });
  const inspect = (saved: AssetFormAttempt, error?: unknown) =>
    inspectAssetFormAttempt({
      client,
      sessionId,
      source,
      snapshot,
      saved,
      error,
      locale,
      current,
      complete,
      setUnknown,
      setFailed,
      setConflict,
      clearAttempt: () => {
        attempt.current = null;
      },
      releaseCandidate: () => {
        keepCandidate.current = false;
      },
    });
  const save = async (continueImport = false) => {
    if (pending.current || unknown || conflict || naming?.blocked || choicePending) return;
    if (source.kind !== 'import' && !snapshot) return;
    const prepared = prepareAssetFormSave({
      source: source.kind === 'import' ? { ...source, association } : source,
      snapshot,
      fields,
      preview: naming?.value,
      reuse,
      capture,
      captureChanged,
      languages,
      languageChanged,
      material: draft.material,
    });
    if (prepared.invalid) {
      setValidationAttempt((value) => value + 1);
      setLeaving(false);
      return;
    }
    if (!dirty) {
      onClose();
      return;
    }
    const saved = prepared.attempt;
    attempt.current = saved;
    keepCandidate.current = true;
    pending.current = true;
    setBusy(true);
    setFailed(undefined);
    setLeaving(false);
    try {
      const result = await submitAssetFormAttempt(client, sessionId, saved);
      if (current()) await complete(result, continueImport && blocker.state !== 'blocked');
    } catch (error) {
      if (current()) {
        if (naming && source.kind === 'import' && source.onUnconfirmed) {
          if (error instanceof Error && error.message === EDIT_OUTCOME_UNKNOWN)
            source.onUnconfirmed(saved.operationId);
          else {
            attempt.current = null;
            keepCandidate.current = false;
            naming.recheck(error);
            if (!String(error).includes('naming ')) setFailed(t(locale, 'app.assets.saveFailed'));
          }
          return;
        }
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
  const idle = () => !pending.current && !unknown;
  return {
    fields,
    naming,
    ...draft,
    dirty,
    captureEnabled,
    importFields,
    choicePending,
    languages,
    setLanguages,
    capture,
    setCapture,
    setFields: (next: typeof fields) => {
      if (fields.displayName !== next.displayName && typeof failed === 'object')
        setFailed(undefined);
      setFields(next);
    },
    association,
    setAssociation,
    snapshot,
    reuse,
    setReuse,
    busy,
    failed: typeof failed === 'string' ? failed : undefined,
    nameError: typeof failed === 'object' ? failed.nameError : undefined,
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
      if (idle()) onClose();
    },
    stay: () => {
      if (!idle()) return;
      setLeaving(false);
      if (blocker.state === 'blocked') blocker.reset();
    },
    discard: () => {
      if (!idle()) return;
      onClose();
      if (blocker.state === 'blocked') blocker.proceed();
    },
    useLatest: () => {
      if (conflict) adopt(conflict);
    },
  };
}
