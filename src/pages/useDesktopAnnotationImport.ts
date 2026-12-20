import { useEffect, useRef, useState } from 'react';
import {
  createDesktopClient,
  EDIT_OUTCOME_UNKNOWN,
  type AnnotationImportFields,
  type CustomFieldDefinition,
  type MetadataSnapshot,
  type ProjectLanguage,
} from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import { validDesktopFields } from './desktopCustomFieldDraft';
import { useToast } from '../contexts/ToastContext';
import { t, useLocale } from '../i18n';

type Picked = Exclude<
  Awaited<ReturnType<NonNullable<DesktopReadHost['chooseImportFile']>>>,
  { cancelled: true }
>;
type Client = ReturnType<typeof createDesktopClient>;
export function useDesktopAnnotationImport(
  host: Pick<
    DesktopReadHost,
    'desktopCall' | 'onTextClose' | 'reportTextClose' | 'chooseImportFile'
  >,
  sessionId: string,
  picked: Picked,
  onImported: () => Promise<unknown>,
  onClose: () => void,
) {
  const [selection, setSelection] = useState(picked);
  const lexicon = /\.lift$/i.test(selection.fileName);
  const locale = useLocale();
  const { showToast } = useToast();
  const [data, setData] = useState<{
    project: MetadataSnapshot;
    languages: ProjectLanguage[];
    fields: CustomFieldDefinition[];
    preview: Awaited<ReturnType<Client['previewImport']>> | null;
  } | null>(null);
  const [draft, setDraft] = useState({
    people: {} as Record<string, string>,
    name: picked.fileName.replace(/\.[^.]+$/, ''),
    object: '',
    working: '',
    fields: {} as Record<string, unknown>,
    layerFields: {} as Record<string, unknown>,
  });
  const [state, setState] = useState({
    busy: true,
    failed: false,
    unknown: false,
    consumed: false,
    validation: 0,
    exchangeFailed: false,
  });
  const control = useRef<{
    live: boolean;
    flight: boolean;
    attempt: { input: Parameters<Client['importFile']>[1]; operationId: string } | null;
  }>({ live: false, flight: false, attempt: null });
  const client = createDesktopClient({ desktopCall: host.desktopCall });
  const current = () => control.current.live && readOpenProjectSession() === sessionId;
  const load = async () => {
    if (control.current.flight) return;
    control.current.flight = true;
    setState((s) => ({ ...s, busy: true, failed: false }));
    try {
      const overview = await client.getProjectOverview(sessionId);
      const [project, languages, fields, preview] = await Promise.all([
        client.getProjectMetadata(sessionId, overview.project.id),
        client.listLanguages(sessionId),
        client.listCustomFieldDefinitions(sessionId),
        lexicon ? null : client.previewImport(sessionId, selection),
      ]);
      if (!current()) return;
      setData({
        preview,
        project,
        languages,
        fields: fields.filter((f) => f.targetType === 'manuscript' || f.targetType === 'layer'),
      });
      setDraft((d) => ({
        ...d,
        object: project.objectLanguages.length === 1 ? project.objectLanguages[0]!.languageId : '',
        working:
          project.workingLanguages.length === 1 ? project.workingLanguages[0]!.languageId : '',
      }));
    } catch {
      if (current()) setState((s) => ({ ...s, failed: true }));
    } finally {
      control.current.flight = false;
      if (control.current.live) setState((s) => ({ ...s, busy: false }));
    }
  };
  useEffect(() => {
    const state = control.current;
    state.live = true;
    void load();
    return () => {
      state.live = false;
    };
    // Initialization belongs to the keyed file selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (state.busy || state.unknown) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', unload);
    const stop = host.onTextClose?.((token) =>
      host.reportTextClose?.(state.busy || state.unknown ? 'stay' : 'saved', token),
    );
    return () => {
      window.removeEventListener('beforeunload', unload);
      stop?.();
    };
  }, [host, state.busy, state.unknown]);
  const done = async (result: { written: number; unprojected: unknown[] }) => {
    if (!current()) return;
    // The receipt is already committed; a refresh failure must never resubmit the import.
    if (result.written > 0) {
      try {
        await onImported();
      } catch {
        showToast(t(locale, 'app.workspace.loadFailed'), 'error');
      }
    }
    if (current()) {
      if (result.written === 0 || result.unprojected.length > 0)
        showToast(t(locale, 'app.annotationImport.partial'), 'error');
      onClose();
    }
  };
  const invalid =
    data !== null &&
    !lexicon &&
    (!draft.name.trim() ||
      data.preview?.sources.some(({ source }) => !draft.people[source]) ||
      !draft.object ||
      !draft.working ||
      !validDesktopFields(
        data.fields.filter((f) => f.targetType === 'manuscript'),
        draft.fields,
      ) ||
      !validDesktopFields(
        data.fields.filter((f) => f.targetType === 'layer'),
        draft.layerFields,
      ));
  const submit = async () => {
    if (control.current.flight || state.unknown || state.consumed || !data) return;
    setState((s) => ({ ...s, validation: s.validation + 1 }));
    if (invalid) return;
    const configuration: AnnotationImportFields = {
      title: { und: draft.name },
      objectLanguageId: draft.object,
      workingLanguageId: draft.working,
      fieldValues: draft.fields,
      layerFieldValues: draft.layerFields,
    };
    const preview = data.preview;
    const participants = preview && {
      basis: preview.basis,
      choices: preview.sources.map(({ source }) => {
        const selected = draft.people[source];
        if (selected === 'create') return { source, create: true as const };
        const person = preview.candidates.find((p) => 'id:' + p.id === selected)!;
        return { source, existing: person.id, revision: person.revision };
      }),
    };
    const input = {
      grantId: selection.grantId,
      ...(selection.rolesGrantId === undefined ? {} : { rolesGrantId: selection.rolesGrantId }),
      ...(lexicon ? {} : { configuration }),
      ...(participants ? { participants } : {}),
    };
    const operationId = crypto.randomUUID();
    control.current.attempt = { input, operationId };
    control.current.flight = true;
    setState((s) => ({ ...s, busy: true }));
    try {
      await done(await client.importFile(sessionId, input, operationId));
    } catch (error) {
      if (current()) {
        const unknown = error instanceof Error && error.message === EDIT_OUTCOME_UNKNOWN;
        setState((s) => ({ ...s, unknown, consumed: !unknown }));
      }
    } finally {
      control.current.flight = false;
      if (control.current.live) setState((s) => ({ ...s, busy: false }));
    }
  };
  const check = async () => {
    const attempt = control.current.attempt;
    if (!attempt || control.current.flight) return;
    control.current.flight = true;
    setState((s) => ({ ...s, busy: true }));
    try {
      const result = await client.inspectImport(sessionId, attempt.input, attempt.operationId);
      if (!current()) return;
      if (result.status === 'committed')
        await done(result.result as Awaited<ReturnType<Client['importFile']>>);
      else if (result.status === 'not-submitted')
        setState((s) => ({ ...s, unknown: false, consumed: true }));
    } catch {
      // The panel keeps the unresolved receipt and the check action visible.
    } finally {
      control.current.flight = false;
      if (control.current.live) setState((s) => ({ ...s, busy: false }));
    }
  };
  const reselect = async () => {
    if (control.current.flight || state.unknown || !host.chooseImportFile) return;
    control.current.flight = true;
    setState((s) => ({ ...s, busy: true }));
    try {
      const next = await host.chooseImportFile(sessionId);
      if ('cancelled' in next) return;
      if (!current()) {
        await client.releaseImport(sessionId, next);
        return;
      }
      let preview;
      try {
        preview = /\.lift$/i.test(next.fileName)
          ? null
          : await client.previewImport(sessionId, next);
        await client.releaseImport(sessionId, selection);
      } catch (error) {
        await client.releaseImport(sessionId, next);
        throw error;
      }
      if (!current()) {
        await client.releaseImport(sessionId, next);
        return;
      }
      setSelection(next);
      setDraft((d) => ({ ...d, people: {} }));
      setData((d) => d && { ...d, preview });
      control.current.attempt = null;
      setState((s) => ({ ...s, consumed: false, unknown: false, exchangeFailed: false }));
    } catch {
      if (current()) setState((s) => ({ ...s, exchangeFailed: true }));
    } finally {
      control.current.flight = false;
      if (control.current.live) setState((s) => ({ ...s, busy: false }));
    }
  };
  const close = async () => {
    if (control.current.flight || state.unknown) return;
    control.current.flight = true;
    try {
      await client.releaseImport(sessionId, selection);
      if (current()) onClose();
    } catch {
      if (current()) setState((s) => ({ ...s, exchangeFailed: true }));
    } finally {
      control.current.flight = false;
    }
  };
  return {
    selection,
    reselect,
    invalid,
    lexicon,
    data,
    draft,
    setDraft,
    state,
    load,
    submit,
    check,
    close,
  };
}
