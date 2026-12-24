import { projectLanguagePaths } from './projectLanguagePaths';
import { DesktopLayerCreationDialog } from '../components/desktop/DesktopLayerCreationDialog';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createDesktopClient,
  EDIT_OUTCOME_UNKNOWN,
  type CustomFieldDefinition,
  type MetadataSnapshot,
} from '../app/desktopProjectReadPageAccess';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import { readDesktopProjectHost, type DesktopReadHost } from '../desktop/projectReadHost';
import { useToast } from '../contexts/ToastContext';
import { dashboardTitle } from './desktopDashboardDisplay';
import { validDesktopFields } from './desktopCustomFieldDraft';
import { layerErrorText } from './desktopTranscriptionLayerCommands';
import { t, useLocale } from '../i18n';

type Client = ReturnType<typeof createDesktopClient>;
type Params = Parameters<Client['createLayer']>[1];
interface Offer {
  sessionId: string;
  params: Params;
  languages: MetadataSnapshot['objectLanguages'];
  names: ReturnType<typeof projectLanguagePaths>;
  definitions: CustomFieldDefinition[];
}

/** Only the language/required-field format gate; full layer settings remain in 1d-4. */
export function useDesktopLayerCreation(input: {
  sessionId: string | null;
  desktopCall: DesktopReadHost['desktopCall'] | undefined;
  manuscriptId: string | null;
  refresh: () => Promise<unknown>;
}) {
  const locale = useLocale();
  const { showToast } = useToast();
  const latest = useRef(input);
  latest.current = input;
  const [offer, setOffer] = useState<Offer | null>(null);
  const [draft, setDraft] = useState<{
    name: string;
    language: string;
    values: Record<string, unknown>;
    validation: number;
    error?: string;
  }>({ name: '', language: '', values: {}, validation: 0 });
  const { name, language, values, validation } = draft;
  const patchDraft = (patch: Partial<typeof draft>) =>
    setDraft((previous) => ({ ...previous, error: '', ...patch }));
  const [busy, setBusy] = useState(false),
    [unknown, setUnknown] = useState(false),
    [stuck, setStuck] = useState(false);
  const control = useRef<{
    flight: boolean;
    live: boolean;
    request: { offer: Offer; params: Params; id: string } | null;
    recheck: boolean;
    done: ((result: unknown) => void) | null;
  }>({ flight: false, live: false, request: null, recheck: false, done: null });
  const finish = (result: unknown) => {
    control.current.done?.(result);
    control.current.done = null;
  };
  const host = readDesktopProjectHost();
  const current = useCallback(
    (seen: Offer) =>
      control.current.live &&
      latest.current.sessionId === seen.sessionId &&
      latest.current.manuscriptId === seen.params.manuscriptId &&
      readOpenProjectSession() === seen.sessionId,
    [],
  );
  const leave = useCallback(
    (seen: Offer | null) => {
      setOffer(null);
      setUnknown(false);
      setStuck(false);
      control.current.request = null;
      control.current.recheck = false;
      control.current.done?.(null);
      control.current.done = null;
      if (seen === null || !current(seen)) return;
      void latest.current.refresh().catch(() => {
        if (current(seen)) showToast(t(locale, 'app.workspace.refreshAfterWrite'), 'warning', 0);
      });
    },
    [current, locale, showToast],
  );
  useEffect(() => {
    const state = control.current;
    state.live = true;
    return () => {
      state.live = false;
      state.done?.(null);
      state.done = null;
    };
  }, []);
  useEffect(() => {
    if (!busy && (!unknown || stuck)) return;
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', unload);
    const stop = host?.onTextClose?.((token) => host.reportTextClose?.('stay', token));
    return () => {
      window.removeEventListener('beforeunload', unload);
      stop?.();
    };
  }, [busy, unknown, stuck, host]);
  useEffect(() => {
    if (!offer || busy || !unknown || current(offer)) return;
    leave(null);
  }, [offer, unknown, busy, input.sessionId, input.manuscriptId, current, leave]);
  const complete = async (seen: Offer, result: unknown) => {
    if (!current(seen)) return;
    setOffer(null);
    setUnknown(false);
    setStuck(false);
    control.current.request = null;
    finish(result);
    try {
      await latest.current.refresh();
    } catch {
      if (current(seen)) showToast(t(locale, 'app.workspace.refreshAfterWrite'), 'warning', 0);
    }
  };
  const submit = async (seen: Offer, params: Params) => {
    if (control.current.flight || !current(seen) || !latest.current.desktopCall) return;
    control.current.flight = true;
    setBusy(true);
    const id = crypto.randomUUID();
    control.current.request = { offer: seen, params: structuredClone(params), id };
    control.current.recheck = false;
    try {
      const result = await createDesktopClient({
        desktopCall: latest.current.desktopCall,
      }).createLayer(seen.sessionId, params, id);
      await complete(seen, result);
    } catch (error) {
      if (current(seen)) {
        setOffer(seen);
        setUnknown(error instanceof Error && error.message === EDIT_OUTCOME_UNKNOWN);
        if (!(error instanceof Error && error.message === EDIT_OUTCOME_UNKNOWN)) {
          patchDraft({
            error: layerErrorText(locale, error instanceof Error ? error.message : ''),
          });
        }
      }
    } finally {
      control.current.flight = false;
      if (control.current.live) setBusy(false);
    }
  };
  const check = async () => {
    const saved = control.current.request;
    if (!saved || control.current.flight || !latest.current.desktopCall) return;
    if (!current(saved.offer)) return leave(null);
    control.current.flight = true;
    setBusy(true);
    try {
      const found = await createDesktopClient({
        desktopCall: latest.current.desktopCall,
      }).inspectLayerCreation(saved.offer.sessionId, saved.params, saved.id);
      if (!current(saved.offer)) return leave(null);
      if (found.status === 'committed') await complete(saved.offer, found.result);
      else if (found.status === 'not-submitted') {
        control.current.request = null;
        setUnknown(false);
        setStuck(false);
      } else {
        control.current.request = null;
        control.current.recheck = true;
        setUnknown(false);
        setStuck(false);
        patchDraft({ error: t(locale, 'app.desktopTranscription.layerCreateConflict') });
      }
    } catch {
      if (current(saved.offer)) {
        setStuck(true);
      } else leave(null);
    } finally {
      control.current.flight = false;
      if (control.current.live) setBusy(false);
    }
  };
  const create = async (
    params: Params,
    role: 'object' | 'working',
    done?: (result: unknown) => void,
  ) => {
    const seen = latest.current;
    if (
      control.current.flight ||
      offer !== null ||
      seen.sessionId === null ||
      seen.desktopCall === undefined ||
      seen.manuscriptId === null
    ) {
      done?.(null);
      return;
    }
    control.current.done = done ?? null;
    control.current.flight = true;
    setBusy(true);
    let next: Offer | undefined;
    try {
      const client = createDesktopClient({ desktopCall: seen.desktopCall });
      const [metadata, languages, definitions] = await Promise.all([
        client.getManuscriptMetadata(seen.sessionId, seen.manuscriptId),
        client.listLanguages(seen.sessionId),
        client.listCustomFieldDefinitions(seen.sessionId),
      ]);
      const members =
        params.contentType === 'point'
          ? []
          : role === 'object'
            ? metadata.objectLanguages
            : metadata.workingLanguages;
      if (params.contentType !== 'point' && members.length === 0)
        throw new Error(
          role === 'working'
            ? 'layer working language is missing'
            : 'layer object language is missing',
        );
      const defaultId = params.languageId ?? (members.length === 1 ? members[0]!.languageId : '');
      next = {
        sessionId: seen.sessionId,
        params,
        languages: members,
        names: projectLanguagePaths(languages, locale),
        definitions: definitions.filter((field) => field.targetType === 'layer' && field.required),
      };
      if (!current(next)) return finish(null);
      setDraft({
        name: dashboardTitle(params.name, locale),
        language: defaultId,
        values: params.fieldValues ?? {},
        validation: 0,
      });
      if ((defaultId || params.contentType === 'point') && next.definitions.length === 0) {
        control.current.flight = false;
        await submit(next, { ...params, languageId: defaultId || null, languages: members });
      } else setOffer(next);
    } catch (error) {
      finish(null);
      if (control.current.live && latest.current.sessionId === seen.sessionId)
        showToast(layerErrorText(locale, error instanceof Error ? error.message : ''), 'error');
    } finally {
      control.current.flight = false;
      if (control.current.live) setBusy(false);
    }
  };
  const confirm = () => {
    if (!offer || busy) return;
    patchDraft({ validation: validation + 1 });
    if (
      !name.trim() ||
      (offer.params.contentType !== 'point' && !language) ||
      !validDesktopFields(offer.definitions, values)
    ) {
      patchDraft({ error: t(locale, 'app.customFields.invalid') });
      return;
    }
    void submit(offer, {
      ...offer.params,
      name: { und: name.trim().normalize('NFC') },
      languageId: language || null,
      languages: offer.languages,
      fieldValues: values,
    });
  };
  return {
    create,
    dialog:
      offer && latest.current.desktopCall ? (
        <DesktopLayerCreationDialog
          host={{ desktopCall: latest.current.desktopCall }}
          sessionId={offer.sessionId}
          contentType={offer.params.contentType}
          name={name}
          onNameChange={(name) => patchDraft({ name })}
          language={language}
          onLanguageChange={(language) => patchDraft({ language })}
          languages={offer.languages}
          names={offer.names}
          definitions={offer.definitions}
          values={values}
          onValuesChange={(values) => patchDraft({ values })}
          busy={busy}
          unknown={unknown}
          validation={validation}
          error={draft.error ?? ''}
          onSubmit={() => void (unknown ? check() : confirm())}
          onClose={() => !busy && leave(unknown || control.current.recheck ? offer : null)}
        />
      ) : null,
  };
}
