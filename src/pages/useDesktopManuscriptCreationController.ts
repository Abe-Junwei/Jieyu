import { validDesktopFields } from './desktopCustomFieldDraft';
import type { CustomFieldDefinition } from '../app/desktopProjectReadPageAccess';
import { useEffect, useRef, useState } from 'react';
import { createDesktopClient, EDIT_OUTCOME_UNKNOWN } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { CreationCatalogLanguage } from '../desktop/creationCatalogTypes';
import type {
  CreationLanguageLists,
  SelectedCreationLanguage,
} from './desktopProjectCreationDraft';
import { metadataCatalog, metadataLists, existingCreationFields } from './desktopMetadataDraft';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import { readRecordingDuration } from '../desktop/recordingDuration';
import { useDesktopFormToast } from '../hooks/desktop/useDesktopFormToast';
import { t, useLocale } from '../i18n';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';

type Client = ReturnType<typeof createDesktopClient>;
type Media = Awaited<ReturnType<Client['listMedia']>>[number];
export function useDesktopManuscriptCreationController(
  host: DesktopReadHost,
  sessionId: string,
  projectId: string,
  onCreated: (id: string, layerId: string) => void,
  initialMode: 'none' | 'import' = 'none',
) {
  const locale = useLocale();
  const { showToast, clearToast } = useDesktopFormToast();
  const [definitions, setDefinitions] = useState<CustomFieldDefinition[]>([]);
  const [fieldValues, setFieldValues] = useState<Record<string, unknown>>({});
  const [layerFieldValues, setLayerFieldValues] = useState<Record<string, unknown>>({});
  const [validationAttempt, setValidationAttempt] = useState(0);
  const [name, setName] = useState('');
  const [layerName, setLayerName] = useState('');
  const [lists, setLists] = useState<CreationLanguageLists>({ object: [], working: [] });
  const [members, setMembers] = useState<SelectedCreationLanguage[]>([]);
  const [defaultLanguage, setDefaultLanguage] = useState('');
  const [catalog, setCatalog] = useState<CreationCatalogLanguage[]>([]);
  const [media, setMedia] = useState<Media[]>([]);
  const [mode, setMode] = useState<'existing' | 'import' | 'none'>(initialMode);
  const [mediaId, setMediaId] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [unknown, setUnknown] = useState(false);
  useEffect(clearToast, [
    name,
    layerName,
    lists,
    members,
    defaultLanguage,
    mode,
    mediaId,
    fieldValues,
    layerFieldValues,
    clearToast,
  ]);
  const live = useRef(false);
  const pending = useRef(false);
  const attempt = useRef<{
    input: Parameters<Client['createConfiguredManuscript']>[1];
    operationId: string;
  } | null>(null);
  const client = createDesktopClient({ desktopCall: host.desktopCall });
  const current = () => live.current && readOpenProjectSession() === sessionId;
  const load = async () => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const [project, languages, files, fields] = await Promise.all([
        client.getProjectMetadata(sessionId, projectId),
        client.listLanguages(sessionId),
        client.listMedia(sessionId),
        client.listCustomFieldDefinitions(sessionId),
      ]);
      const orthographies = (
        await Promise.all(languages.map((entry) => client.listOrthographies(sessionId, entry.id)))
      ).flat();
      const entries = await metadataCatalog(
        languages,
        orthographies,
        locale,
        host,
        [...project.objectLanguages, ...project.workingLanguages].map((row) => row.languageId),
      );
      if (!current()) return;
      const initial = metadataLists(project, entries);
      setDefinitions(
        fields.filter((field) => field.targetType === 'manuscript' || field.targetType === 'layer'),
      );
      setCatalog(entries);
      setLists(initial);
      setMembers(initial.object);
      setMedia(files);
      setDefaultLanguage(initial.object.length === 1 ? initial.object[0]!.language.draftId : '');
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
    // Draft initialization happens once per keyed creation form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (!busy && !unknown) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', unload);
    const stop = host.onTextClose?.((token) =>
      host.reportTextClose?.(busy || unknown ? 'stay' : 'saved', token),
    );
    return () => {
      window.removeEventListener('beforeunload', unload);
      stop?.();
    };
  }, [busy, unknown, host]);
  const changeMembers = (next: SelectedCreationLanguage[]) => {
    setMembers(next);
    setDefaultLanguage((previous) =>
      next.some((entry) => entry.language.draftId === previous)
        ? previous
        : next.length === 1
          ? next[0]!.language.draftId
          : '',
    );
  };
  const importRecording = async () => {
    if (pending.current || !host.importRecording) return;
    pending.current = true;
    setBusy(true);
    try {
      const picked = await host.importRecording(sessionId);
      if (!current() || 'cancelled' in picked || picked.sessionId !== sessionId) return;
      const existing = media.find(
        (entry) => entry.relpath === picked.relpath && entry.sha256 === picked.sha256,
      );
      const duration = existing?.duration ?? (await readRecordingDuration(picked.url));
      if (!Number.isFinite(duration) || duration <= 0)
        throw new Error('recording duration missing');
      if (!current()) return;
      const registered =
        existing ??
        (await client.createMedia(sessionId, {
          relpath: picked.relpath,
          sha256: picked.sha256,
          filename: picked.filename,
          duration,
        }));
      if (!current()) return;
      setMedia((previous) =>
        previous.some((entry) => entry.id === registered.id) ? previous : [...previous, registered],
      );
      setMode('import');
      setMediaId(registered.id);
    } catch {
      if (current()) showToast(t(locale, 'app.manuscript.importFailed'), 'error');
    } finally {
      pending.current = false;
      if (live.current) setBusy(false);
    }
  };
  const submit = async () => {
    if (pending.current || unknown || failed) return;
    setValidationAttempt((value) => value + 1);
    if (
      !name.trim() ||
      !layerName.trim() ||
      !lists.object.length ||
      !lists.working.length ||
      !members.length ||
      !defaultLanguage ||
      (mode !== 'none' && !mediaId)
    ) {
      showToast(t(locale, 'app.manuscript.required'), 'error');
      return;
    }
    if (
      !validDesktopFields(
        definitions.filter((field) => field.targetType === 'manuscript'),
        fieldValues,
      ) ||
      !validDesktopFields(
        definitions.filter((field) => field.targetType === 'layer'),
        layerFieldValues,
      )
    ) {
      showToast(t(locale, 'app.customFields.invalid'), 'error');
      return;
    }
    const fields = existingCreationFields(name, lists, catalog);
    const layerFields = existingCreationFields(name, { object: members, working: [] }, catalog);
    const input = {
      ...fields,
      fieldValues,
      encodingVersion: 1 as const,
      layerName: { und: layerName.trim().normalize('NFC') },
      mode: mode === 'none' ? ('text' as const) : ('recording' as const),
      mediaId: mode === 'none' ? null : mediaId,
      defaultLanguageId: defaultLanguage,
      layerLanguages: layerFields.objectLanguages,
      newOrthographies: [
        ...new Map(
          [...fields.newOrthographies, ...layerFields.newOrthographies].map((entry) => [
            entry.draftId,
            entry,
          ]),
        ).values(),
      ],
      layerFieldValues,
    };
    const operationId = globalThis.crypto.randomUUID();
    attempt.current = { input, operationId };
    pending.current = true;
    setBusy(true);
    try {
      const result = await client.createConfiguredManuscript(sessionId, input, operationId);
      await emitDesktopDomainEvent({ type: 'project.metadataSaved', sessionId });
      if (current()) onCreated(result.manuscript.id, result.layer.id);
    } catch (error) {
      if (current()) {
        if (error instanceof Error && error.message === EDIT_OUTCOME_UNKNOWN) setUnknown(true);
        else showToast(t(locale, 'app.manuscript.failed'), 'error');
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
      const found = await client.inspectConfiguredManuscript(
        sessionId,
        saved.input,
        saved.operationId,
      );
      if (!current()) return;
      if (found.status === 'committed') {
        await emitDesktopDomainEvent({ type: 'project.metadataSaved', sessionId });
        if (current()) onCreated(found.result.manuscript.id, found.result.layer.id);
      } else if (found.status === 'not-submitted') {
        setUnknown(false);
        attempt.current = null;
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
    manuscriptDefinitions: definitions.filter((field) => field.targetType === 'manuscript'),
    layerDefinitions: definitions.filter((field) => field.targetType === 'layer'),
    fieldValues,
    setFieldValues,
    layerFieldValues,
    setLayerFieldValues,
    name,
    setName,
    layerName,
    setLayerName,
    lists,
    setLists,
    members,
    changeMembers,
    defaultLanguage,
    setDefaultLanguage,
    catalog,
    media,
    mode,
    setMode,
    mediaId,
    setMediaId,
    busy,
    failed,
    unknown,
    load,
    importRecording,
    submit,
    check,
  };
}
