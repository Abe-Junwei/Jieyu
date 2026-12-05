import { validDesktopFields } from './desktopCustomFieldDraft';
import { useEffect, useRef, useState } from 'react';
import { useBlocker } from 'react-router-dom';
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
  metadataCatalog,
  metadataLists,
  existingCreationFields,
  formatMetadataLanguageUses,
} from './desktopMetadataDraft';
import { dashboardTitle } from './desktopDashboardDisplay';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import { useDesktopFormToast } from '../hooks/desktop/useDesktopFormToast';
import { t, tf, useLocale } from '../i18n';
export function useDesktopMetadataController(
  host: DesktopReadHost,
  sessionId: string,
  kind: MetadataKind,
  id: string,
  onClose: () => void,
) {
  const locale = useLocale();
  const { showToast, clearToast } = useDesktopFormToast();
  const [snapshot, setSnapshot] = useState<MetadataSnapshot | null>(null);
  const [catalog, setCatalog] = useState<CreationCatalogLanguage[]>([]);
  const [definitions, setDefinitions] = useState<CustomFieldDefinition[]>([]);
  const [validationAttempt, setValidationAttempt] = useState(0);
  const [name, setName] = useState('');
  const [lists, setLists] = useState<CreationLanguageLists>({ object: [], working: [] });
  const [fieldValues, setFieldValues] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [location, setLocation] = useState('');
  const [unknown, setUnknown] = useState(false);
  const [conflict, setConflict] = useState<MetadataSnapshot | null>(null);
  const [leaving, setLeaving] = useState(false);
  useEffect(clearToast, [name, lists, fieldValues, clearToast]);
  const live = useRef(false);
  const pending = useRef(false);
  const request = useRef<
    Parameters<ReturnType<typeof createDesktopClient>['inspectMetadataUpdate']>[2] | null
  >(null);
  const client = createDesktopClient({ desktopCall: host.desktopCall });
  const current = () => live.current && readOpenProjectSession() === sessionId;
  const read = () =>
    kind === 'project'
      ? client.getProjectMetadata(sessionId, id)
      : client.getManuscriptMetadata(sessionId, id);
  const adopt = (next: MetadataSnapshot, entries: CreationCatalogLanguage[]) => {
    setSnapshot(next);
    setName(dashboardTitle(next.title, locale));
    setLists(metadataLists(next, entries));
    setFieldValues(next.fieldValues);
    setConflict(null);
    request.current = null;
  };
  const load = async () => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const [next, languages, fields, folder] = await Promise.all([
        read(),
        client.listLanguages(sessionId),
        client.listCustomFieldDefinitions(sessionId),
        kind === 'project' ? client.getProjectLocation(sessionId) : Promise.resolve(''),
      ]);
      const orthographies = (
        await Promise.all(
          languages.map((language) => client.listOrthographies(sessionId, language.id)),
        )
      ).flat();
      const entries = await metadataCatalog(
        languages,
        orthographies,
        locale,
        host,
        [...next.objectLanguages, ...next.workingLanguages].map((row) => row.languageId),
      );
      if (!current()) return;
      setCatalog(entries);
      setLocation(folder);
      setDefinitions(fields.filter((field) => field.targetType === kind));
      adopt(next, entries);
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
    // This component is keyed by session and object; drafts do not reset on parent refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const dirty =
    snapshot !== null &&
    (name !== dashboardTitle(snapshot.title, locale) ||
      JSON.stringify(existingCreationFields(name, lists, catalog).objectLanguages) !==
        JSON.stringify(snapshot.objectLanguages) ||
      JSON.stringify(existingCreationFields(name, lists, catalog).workingLanguages) !==
        JSON.stringify(snapshot.workingLanguages) ||
      JSON.stringify(fieldValues) !== JSON.stringify(snapshot.fieldValues));
  const blocker = useBlocker(dirty || busy || unknown);
  useEffect(() => {
    if (blocker.state === 'blocked' && !unknown) setLeaving(true);
  }, [blocker.state, unknown]);
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (!dirty && !busy && !unknown) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', unload);
    const stop = host.onTextClose?.((token) => {
      if (dirty || busy || unknown) {
        if (!unknown) setLeaving(true);
        host.reportTextClose?.('stay', token);
      } else host.reportTextClose?.('saved', token);
    });
    return () => {
      window.removeEventListener('beforeunload', unload);
      stop?.();
    };
  }, [dirty, busy, unknown, host]);
  const complete = async () => {
    const refreshed = await emitDesktopDomainEvent({ type: 'project.metadataSaved', sessionId });
    if (!current()) return;
    onClose();
    if (blocker.state === 'blocked') blocker.proceed();
    showToast(
      t(locale, refreshed ? 'app.metadata.saved' : 'app.workspace.refreshAfterWrite'),
      refreshed ? 'success' : 'warning',
    );
  };
  const save = async () => {
    if (!snapshot || pending.current || unknown || conflict) return;
    setValidationAttempt((value) => value + 1);
    if (!dirty) {
      onClose();
      return;
    }
    if (!name.trim() || lists.object.length === 0 || lists.working.length === 0) {
      setLeaving(false);
      showToast(t(locale, 'app.metadata.required'), 'error');
      return;
    }
    if (!validDesktopFields(definitions, fieldValues)) {
      setLeaving(false);
      showToast(t(locale, 'app.customFields.invalid'), 'error');
      return;
    }
    const titleKey =
      snapshot.title[locale] !== undefined
        ? locale
        : snapshot.title.und !== undefined
          ? 'und'
          : (Object.keys(snapshot.title)[0] ?? 'und');
    const input = {
      id,
      expectedRevision: snapshot.revision,
      patch: {
        ...existingCreationFields(name, lists, catalog),
        title: { [titleKey]: name.trim().normalize('NFC') },
        fieldValues: {
          ...Object.fromEntries(Object.keys(snapshot.fieldValues).map((key) => [key, null])),
          ...fieldValues,
        },
      },
    };
    const attempt = { ...input, operationId: globalThis.crypto.randomUUID() };
    request.current = attempt;
    pending.current = true;
    setBusy(true);
    try {
      await (kind === 'project'
        ? client.updateProjectMetadata(sessionId, input, attempt.operationId)
        : client.updateManuscriptMetadata(sessionId, input, attempt.operationId));
      if (current()) await complete();
    } catch (error) {
      if (!current()) return;
      if (error instanceof Error && error.message === EDIT_OUTCOME_UNKNOWN) {
        setLeaving(false);
        clearToast();
        setUnknown(true);
      } else {
        try {
          const latest = await read();
          if (current() && latest.revision !== snapshot.revision) {
            setLeaving(false);
            clearToast();
            setConflict(latest);
            await emitDesktopDomainEvent({ type: 'project.metadataObserved', sessionId });
            return;
          } else if (current()) {
            const uses = await client.getMetadataLanguageUses(sessionId, kind, {
              id,
              objectLanguages: input.patch.objectLanguages,
              workingLanguages: input.patch.workingLanguages,
            });
            if (current() && uses.length > 0) {
              setLeaving(false);
              showToast(
                tf(locale, 'app.metadata.languageInUse', {
                  uses: formatMetadataLanguageUses(uses, catalog, locale),
                }),
                'error',
                0,
              );
              return;
            }
          }
        } catch {
          /* Keep the original form on read failure. */
        }
        if (current()) showToast(t(locale, 'app.metadata.failed'), 'error');
      }
    } finally {
      pending.current = false;
      if (live.current) setBusy(false);
    }
  };
  const check = async () => {
    const attempt = request.current;
    if (!attempt || pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const result = await client.inspectMetadataUpdate(sessionId, kind, attempt);
      if (!current()) return;
      if (result.status === 'committed') await complete();
      else if (result.status === 'not-submitted') {
        setUnknown(false);
        request.current = null;
      } else showToast(t(locale, 'app.metadata.unknown'), 'error');
    } catch {
      if (current()) showToast(t(locale, 'app.metadata.unknown'), 'error');
    } finally {
      pending.current = false;
      if (live.current) setBusy(false);
    }
  };
  return {
    validationAttempt,
    snapshot,
    location,
    catalog,
    definitions,
    name,
    setName,
    lists,
    setLists,
    fieldValues,
    setFieldValues,
    busy,
    failed,
    unknown,
    conflict,
    leaving,
    dirty,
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
      if (pending.current || unknown) return;
      setLeaving(false);
      if (blocker.state === 'blocked') blocker.reset();
    },
    discard: () => {
      if (pending.current || unknown) return;
      onClose();
      if (blocker.state === 'blocked') blocker.proceed();
    },
    useLatest: () => {
      if (conflict) adopt(conflict, catalog);
    },
  };
}
