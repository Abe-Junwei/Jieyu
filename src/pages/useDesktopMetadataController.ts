import { useEffect, useRef, useState } from 'react';
import type { Blocker } from 'react-router-dom';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import {
  createDesktopClient,
  EDIT_OUTCOME_UNKNOWN,
  type MetadataKind,
  type MetadataSnapshot,
  type CustomFieldDefinition,
} from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { CreationCatalogLanguage } from '../desktop/creationCatalogTypes';
import type { CreationLanguageLists } from './desktopProjectCreationDraft';
import {
  metadataUpdateInput,
  invalidMetadataSection,
  type DirectoryData,
  readDirectory,
  mergeDirectoryLists,
  metadataLists,
  existingCreationFields,
  metadataFieldsChanged,
  languageUseError,
} from './desktopMetadataDraft';
import { dashboardTitle } from './desktopDashboardDisplay';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import { useToast } from '../contexts/ToastContext';
import { t, useLocale } from '../i18n';
export function useDesktopMetadataController(
  host: DesktopReadHost,
  sessionId: string,
  kind: MetadataKind,
  id: string,
  onClose: () => void,
  openingSource = false,
  onSaved?: () => void,
) {
  const locale = useLocale();
  const { showToast } = useToast();
  const [errorText, setErrorText] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<MetadataSnapshot | null>(null);
  const [catalog, setCatalog] = useState<CreationCatalogLanguage[]>([]);
  const [definitions, setDefinitions] = useState<CustomFieldDefinition[]>([]);
  const [validationAttempt, setValidationAttempt] = useState(0);
  const [description, setDescription] = useState('');
  const [name, setName] = useState('');
  const [lists, setLists] = useState<CreationLanguageLists>({ object: [], working: [] });
  const [fieldValues, setFieldValues] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<boolean | { revision: number }>(false);
  const [location, setLocation] = useState('');
  const [unknown, setUnknown] = useState(false);
  const [conflict, setConflict] = useState<MetadataSnapshot | null>(null);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => setErrorText(null), [name, description, lists, fieldValues]);
  const live = useRef(false);
  const pending = useRef(false);
  const client = createDesktopClient({ desktopCall: host.desktopCall });
  const request = useRef<Parameters<typeof client.inspectMetadataUpdate>[2] | null>(null);
  const current = () => live.current && readOpenProjectSession() === sessionId;
  const read = () =>
    kind === 'project'
      ? client.getProjectMetadata(sessionId, id)
      : client.getManuscriptMetadata(sessionId, id);
  const adopt = (next: MetadataSnapshot, entries: CreationCatalogLanguage[]) => {
    const selections = metadataLists(next, entries);
    setSnapshot(next);
    setDescription(next.description ?? '');
    setName(dashboardTitle(next.title, locale));
    setLists(selections);
    setFieldValues(next.fieldValues);
    setConflict(null);
    request.current = null;
  };
  const [historyVersion, advanceHistory] = useState(0);
  const [recordOpen, setRecordOpen] = useState(false);
  const [directory, setDirectory] = useState<DirectoryData>({ nodes: [], schemes: [] });
  const refresh = async (preserve?: { revision: number }) => {
    const [next, languages, fields, folder] = await Promise.all([
      read(),
      client.listLanguages(sessionId),
      client.listCustomFieldDefinitions(sessionId),
      kind === 'project' ? client.getProjectLocation(sessionId) : Promise.resolve(''),
    ]);
    const data = await readDirectory(client, sessionId, languages, next, host, locale);
    const { orthographies, entries } = data;
    if (!current()) return;
    setCatalog(entries);
    setLocation(folder);
    setDefinitions(fields.filter((field) => field.targetType === kind));
    setDirectory({ nodes: languages, schemes: orthographies });
    if (preserve && snapshot) {
      if (next.revision !== preserve.revision) {
        setConflict(next);
        return;
      }
      const merged = mergeDirectoryLists(snapshot, next, entries, lists, setConflict);
      setSnapshot(next);
      setLists(merged);
    } else adopt(next, entries);
  };
  const load = async (preserve?: { revision: number }) => {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await refresh(preserve);
      return true;
    } catch {
      if (current()) setFailed(preserve ?? true);
      return false;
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
    // This component is keyed by session and object; drafts do not reset on parent refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const languageFields = existingCreationFields(name, lists, catalog);
  const dirty =
    snapshot !== null &&
    ((description.trim() ? description : null) !== snapshot.description ||
      name !== dashboardTitle(snapshot.title, locale) ||
      metadataFieldsChanged(snapshot, languageFields, fieldValues));
  const blocker = useRef<Blocker>(null);
  const complete = async (saved?: MetadataSnapshot, closing = false) => {
    const refreshed = await emitDesktopDomainEvent({ type: 'project.metadataSaved', sessionId });
    if (!current()) return;
    if (closing || (onSaved && !blocker.current?.proceed)) {
      if (saved) adopt(saved, catalog);
      else await refresh();
      if (!current()) return;
      setUnknown(false);
      setLeaving(false);
      if (closing) return;
      onSaved?.();
    } else onClose();
    blocker.current?.proceed?.();
    if (openingSource && refreshed) return;
    showToast(
      t(locale, refreshed ? 'app.metadata.saved' : 'app.workspace.refreshAfterWrite'),
      refreshed ? 'success' : 'warning',
    );
  };
  const save = async (
    reveal?: (section: 'basic' | 'languages' | 'custom') => void,
    closing = false,
  ) => {
    if (!snapshot || pending.current || unknown || conflict) return;
    setErrorText(null);
    setValidationAttempt((value) => value + 1);
    if (!dirty) return onClose();
    const invalid = invalidMetadataSection(name, lists, definitions, fieldValues);
    if (invalid) {
      setLeaving(false);
      reveal?.(invalid);
      return 'invalid' as const;
    }
    const input = metadataUpdateInput(snapshot, languageFields, name, description, fieldValues);
    const attempt = { ...input, operationId: globalThis.crypto.randomUUID() };
    request.current = attempt;
    pending.current = true;
    setBusy(true);
    try {
      const saved = await (kind === 'project'
        ? client.updateProjectMetadata(sessionId, input, attempt.operationId)
        : client.updateManuscriptMetadata(sessionId, input, attempt.operationId));
      if (current()) await complete(saved, closing);
      return 'saved' as const;
    } catch (error) {
      if (!current()) return;
      setLeaving(false);
      if (error instanceof Error && error.message === EDIT_OUTCOME_UNKNOWN) {
        setErrorText(null);
        setUnknown(true);
        return 'saveUnknown' as const;
      } else {
        try {
          const latest = await read();
          if (
            current() &&
            (latest.revision !== snapshot.revision ||
              latest.lifecycleGeneration !== snapshot.lifecycleGeneration)
          ) {
            setErrorText(null);
            setConflict(latest);
            await emitDesktopDomainEvent({ type: 'project.metadataObserved', sessionId });
            return 'conflict' as const;
          } else if (current() && kind === 'manuscript') {
            const message = await languageUseError(client, sessionId, input, catalog, locale);
            if (current() && message) {
              setErrorText(message);
              return;
            }
          }
        } catch {
          /* Keep the original form on read failure. */
        }
        if (current()) setErrorText(t(locale, 'app.metadata.failed'));
      }
    } finally {
      pending.current = false;
      if (live.current) setBusy(false);
    }
  };
  const check = async (closing = false) => {
    const attempt = request.current;
    if (!attempt || pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const result = await client.inspectMetadataUpdate(sessionId, kind, attempt);
      if (!current()) return;
      if (result.status === 'committed') {
        await complete(undefined, closing);
        return 'saved' as const;
      }
      if (result.status === 'not-submitted') {
        setUnknown(false);
        request.current = null;
        return 'saveFailed' as const;
      }
    } catch {
      // The panel already shows the pending outcome and keeps the check action available.
    } finally {
      pending.current = false;
      if (live.current) setBusy(false);
    }
    return 'saveUnknown' as const;
  };
  return {
    guard: { host, dirty, busy, unknown: unknown || recordOpen, setLeaving, blockerRef: blocker },
    errorText,
    validationAttempt,
    snapshot,
    location,
    catalog,
    definitions,
    name,
    setName,
    description,
    setDescription,
    lists,
    setLists,
    fieldValues,
    setFieldValues,
    busy,
    failed: !!failed,
    unknown,
    conflict,
    leaving,
    dirty,
    historyVersion,
    reloadHistory: async () => {
      if (await load()) advanceHistory((v) => v + 1);
      else {
        setSnapshot(null);
        throw Error('history readback failed');
      }
    },
    load: () => load(typeof failed === 'object' ? failed : undefined),
    ...directory,
    recordOpen,
    setRecordOpen,
    refreshDirectory: async (revision: number) => {
      const refreshed = await emitDesktopDomainEvent({ type: 'project.metadataSaved', sessionId });
      await load({ revision });
      if (!refreshed && current())
        showToast(t(locale, 'app.workspace.refreshAfterWrite'), 'warning');
    },
    save,
    check,
    close: () => {
      if (!pending.current && !unknown) {
        if (dirty) setLeaving(true);
        else onClose();
      }
    },
    stay: () => {
      if (pending.current || unknown) return;
      setLeaving(false);
      blocker.current?.reset?.();
    },
    discard: () => {
      if (pending.current || unknown) return;
      onClose();
      blocker.current?.proceed?.();
    },
    resetDraft: () => {
      if (!snapshot || pending.current || unknown) return;
      if (conflict) void load();
      else adopt(snapshot, catalog);
      setLeaving(false);
      setValidationAttempt(0);
      blocker.current?.reset?.();
    },
    useLatest: () => void load(),
  };
}
