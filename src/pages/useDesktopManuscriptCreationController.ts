import { validDesktopFields } from './desktopCustomFieldDraft';
import type { CustomFieldDefinition } from '../app/desktopProjectReadPageAccess';
import { useEffect, useRef, useState } from 'react';
import { createDesktopClient, EDIT_OUTCOME_UNKNOWN } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { CreationCatalogLanguage } from '../desktop/creationCatalogTypes';
import type { CreationLanguageLists } from './desktopProjectCreationDraft';
import {
  metadataCatalog,
  manuscriptLanguageLists,
  manuscriptCreationInput,
  manuscriptMembership,
} from './desktopMetadataDraft';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import { readRecordingDuration } from '../desktop/recordingDuration';
import { useDesktopFormToast } from '../hooks/desktop/useDesktopFormToast';
import { t, useLocale, type Locale } from '../i18n';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';

function manuscriptFailureText(locale: Locale, error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  if (message === 'media is missing' || message.endsWith(': media is missing'))
    return t(locale, 'app.manuscript.recordingMissing');
  return t(locale, 'app.manuscript.failed');
}

type Client = ReturnType<typeof createDesktopClient>;
type Media = Awaited<ReturnType<Client['listMedia']>>[number];
export function useDesktopManuscriptCreationController(
  host: DesktopReadHost,
  sessionId: string,
  projectId: string,
  onCreated: (id: string) => void,
  initialMode: 'none' | 'import' = 'none',
) {
  const locale = useLocale();
  const { showToast, clearToast } = useDesktopFormToast();
  const [definitions, setDefinitions] = useState<CustomFieldDefinition[]>([]);
  const [fieldValues, setFieldValues] = useState<Record<string, unknown>>({});
  const [validationAttempt, setValidationAttempt] = useState(0);
  const [name, setName] = useState('');
  const [lists, setLists] = useState<CreationLanguageLists>({ object: [], working: [] });
  const [allowed, setAllowed] = useState<CreationLanguageLists>({ object: [], working: [] });
  const [catalog, setCatalog] = useState<CreationCatalogLanguage[]>([]);
  const [media, setMedia] = useState<Media[]>([]);
  const [mode, setMode] = useState<'existing' | 'import' | 'none'>(initialMode);
  const [mediaId, setMediaId] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [unknown, setUnknown] = useState(false);
  useEffect(clearToast, [name, lists, mode, mediaId, fieldValues, clearToast]);
  const live = useRef(false);
  const pending = useRef(false);
  const attempt = useRef<{
    input: Parameters<Client['createConfiguredManuscript']>[1];
    operationId: string;
  } | null>(null);
  const client = createDesktopClient({ desktopCall: host.desktopCall });
  // The first transcription layer is created right after the manuscript. A failure leaves the manuscript, which offers "new layer".
  const ensureFirstLayer = async (
    manuscriptId: string,
    languages: { languageId: string }[],
  ) => {
    const languageId = languages[0]?.languageId;
    if (!languageId) return;
    try {
      if ((await client.listLayers(sessionId, manuscriptId)).length) return;
      await client.createLayer(
        sessionId,
        {
          manuscriptId,
          key: 'tx',
          name: { und: 'Transcription' },
          tierType: 'time-aligned',
          contentType: 'transcription',
          languageId,
          languages: languages.map((row) => ({ languageId: row.languageId })),
        },
        globalThis.crypto.randomUUID(),
      );
    } catch {
      /* the empty workspace still offers a new transcription layer */
    }
  };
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
      const initial = manuscriptLanguageLists(project, entries);
      setDefinitions(fields.filter((field) => field.targetType === 'manuscript'));
      setCatalog(entries);
      setAllowed(initial);
      setLists(initial);
      setMedia(files);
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
      !lists.object.length ||
      !lists.working.length ||
      (mode !== 'none' && !mediaId)
    ) {
      showToast(t(locale, 'app.manuscript.required'), 'error');
      return;
    }
    if (!validDesktopFields(definitions, fieldValues)) {
      showToast(t(locale, 'app.customFields.invalid'), 'error');
      return;
    }
    const input = manuscriptCreationInput(name, lists, catalog, fieldValues, mode, mediaId);
    const operationId = globalThis.crypto.randomUUID();
    attempt.current = { input, operationId };
    pending.current = true;
    setBusy(true);
    try {
      const result = await client.createConfiguredManuscript(sessionId, input, operationId);
      await ensureFirstLayer(result.manuscript.id, result.objectLanguages);
      await emitDesktopDomainEvent({ type: 'project.metadataSaved', sessionId });
      if (current()) onCreated(result.manuscript.id);
    } catch (error) {
      if (current()) {
        if (error instanceof Error && error.message === EDIT_OUTCOME_UNKNOWN) setUnknown(true);
        else showToast(manuscriptFailureText(locale, error), 'error');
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
        manuscriptMembership(saved.input),
        saved.operationId,
      );
      if (!current()) return;
      if (found.status === 'committed') {
        await ensureFirstLayer(found.result.manuscript.id, found.result.objectLanguages);
        await emitDesktopDomainEvent({ type: 'project.metadataSaved', sessionId });
        if (current()) onCreated(found.result.manuscript.id);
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
    manuscriptDefinitions: definitions,
    fieldValues,
    setFieldValues,
    name,
    setName,
    lists,
    setLists,
    allowed,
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
