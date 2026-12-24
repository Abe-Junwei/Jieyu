import { projectLanguagePaths } from './projectLanguagePaths';
import { shownLanguageNames } from './shownLanguageNames';
import { desktopQueryKeys } from '../desktop/desktopQueryKeys';
import type { TextLanguageControllerInput as Input } from './desktopTranscriptionMetadataTypes';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import {
  createDesktopClient,
  type LayerLanguageMember,
  type ProjectLanguage,
  type ProjectOrthography,
} from '../app/desktopProjectReadPageAccess';
import type { TextLanguageState } from '../app/desktopProjectReadPageAccess';
import type { TextLanguageRange } from '../app/desktopProjectReadPageAccess';
import type { FormTextSelection } from '../utils/desktopFormTextSelection';
import { t, type DictKey } from '../i18n';
import { useToast } from '../contexts/ToastContext';
import { layerLabel } from './DesktopTranscriptionLayerRows';
import { DesktopTextLanguageDialog } from './DesktopTextLanguageDialog';
import type { ContextMenuItem } from '../components/ContextMenu';
type Payload = Parameters<ReturnType<typeof createDesktopClient>['markTextLanguage']>[1];
export function useDesktopTextLanguages(input: Input) {
  const live = useRef(input);
  live.current = input;
  const flight = useRef(0),
    writing = useRef(false),
    pending = useRef<Payload | null>(null);
  const [busy, setBusy] = useState(false),
    [visible, setVisible] = useState(false),
    [unknown, setUnknown] = useState(false);
  const [error, setError] = useState<DictKey | null>(null);
  const [request, setRequest] = useState<{
    sessionId: string;
    manuscriptId: string | null;
    unitId: string;
    textLayerId: string;
    state: TextLanguageState;
    selection?: FormTextSelection;
    anchor?: HTMLElement;
    review: boolean;
    revision: number;
    reselect: boolean;
    members: {
      id: string;
      name: string;
      shown?: string;
      aliases: readonly string[];
      orthography: string;
    }[];
  } | null>(null);
  const toast = useToast();
  const catalog = useQuery({
    queryKey: desktopQueryKeys.languages(input.sessionId ?? ''),
    enabled: !!input.sessionId && !!input.desktopCall && input.hasRanges === true,
    queryFn: async () =>
      (await input.desktopCall!(
        input.sessionId!,
        'catalog.listLanguages',
        {},
      )) as ProjectLanguage[],
  });
  const paths = useMemo(
    () => projectLanguagePaths(catalog.data ?? [], input.locale),
    [catalog.data, input.locale],
  );
  const displays = useQuery({
    queryKey: [...desktopQueryKeys.session(input.sessionId ?? ''), 'languageDisplays'],
    enabled: !!input.sessionId && !!input.desktopCall && input.hasRanges === true,
    queryFn: async () => {
      const client = createDesktopClient({ desktopCall: input.desktopCall! });
      const project = await client.getProject(input.sessionId!);
      if (!project) return [];
      return (await client.getProjectMetadata(input.sessionId!, project.id)).languageDisplays ?? [];
    },
  });
  const shown = useMemo(
    () =>
      shownLanguageNames(
        catalog.data && displays.data
          ? { nodes: catalog.data, displays: displays.data }
          : undefined,
        (catalog.data ?? []).map((node) => node.id),
        input.locale,
      ),
    [catalog.data, displays.data, input.locale],
  );
  useEffect(() => {
    flight.current++;
    setRequest(null);
    setVisible(false);
    pending.current = null;
    setUnknown(false);
  }, [input.sessionId, input.manuscriptId]);
  async function open(
    unitId: string,
    textLayerId: string,
    review: boolean,
    selection?: FormTextSelection,
    anchor?: HTMLElement,
    reselect = false,
  ) {
    const { sessionId, desktopCall, manuscriptId, locale } = live.current;
    if (!sessionId || !desktopCall || writing.current) return;
    if (pending.current && request) {
      setVisible(true);
      return;
    }
    const token = ++flight.current;
    try {
      const client = createDesktopClient({ desktopCall });
      const [state, layerMembers, catalog, project] = await Promise.all([
        client.readTextLanguages(sessionId, unitId, textLayerId),
        desktopCall(sessionId, 'layers.listLanguageMembers', {
          id: textLayerId,
        }) as Promise<LayerLanguageMember[]>,
        desktopCall(sessionId, 'catalog.listLanguages', {}) as Promise<ProjectLanguage[]>,
        client.getProject(sessionId),
      ]);
      if (selection && selection.body !== state.basis.baseBody)
        throw new Error('text language selection changed');
      const memberPaths = projectLanguagePaths(catalog, locale);
      const memberNames = shownLanguageNames(
        project
          ? {
              nodes: catalog,
              displays:
                (await client.getProjectMetadata(sessionId, project.id)).languageDisplays ?? [],
            }
          : undefined,
        catalog.map((node) => node.id),
        locale,
      );
      const members = await Promise.all(
        layerMembers.map(async (m) => {
          const orthos = (await desktopCall(sessionId, 'orthographies.list', {
            languageId: m.languageId,
          })) as ProjectOrthography[];
          const path = memberPaths.get(m.languageId)?.path ?? m.languageId;
          return {
            id: m.languageId,
            name: path,
            shown: memberNames.get(m.languageId) ?? path,
            aliases: memberPaths.get(m.languageId)?.aliases ?? [],
            orthography: m.orthographyId
              ? layerLabel(
                  orthos.find((o) => o.id === m.orthographyId)?.name ?? {},
                  locale,
                  m.orthographyId,
                )
              : t(locale, 'app.desktopTranscription.layerBindingUnset'),
          };
        }),
      );
      if (
        token !== flight.current ||
        live.current.sessionId !== sessionId ||
        live.current.manuscriptId !== manuscriptId
      )
        return;
      setError(null);
      setUnknown(false);
      setRequest({
        sessionId,
        manuscriptId,
        unitId,
        textLayerId,
        state,
        review,
        revision: token,
        reselect,
        members,
        ...(selection ? { selection } : {}),
        ...(anchor ? { anchor } : {}),
      });
      setVisible(true);
    } catch {
      toast.showToast(t(locale, 'app.desktopTranscription.languageStale'), 'error');
    }
  }
  async function recheck() {
    if (
      !request ||
      writing.current ||
      pending.current ||
      !live.current.desktopCall ||
      live.current.sessionId !== request.sessionId
    )
      return;
    await open(request.unitId, request.textLayerId, true, undefined, request.anchor, true);
  }
  async function submit(start: number, end: number, languageId: string | null) {
    if (!request || writing.current || live.current.readOnly) return;
    const { sessionId, desktopCall, manuscriptId, locale } = live.current;
    if (
      !sessionId ||
      !desktopCall ||
      sessionId !== request.sessionId ||
      manuscriptId !== request.manuscriptId
    )
      return;
    writing.current = true;
    setBusy(true);
    setError(null);
    const payload = pending.current ?? {
      unitId: request.unitId,
      textLayerId: request.textLayerId,
      basis: request.state.basis,
      start,
      end,
      languageId,
      ...(!featureFlags.desktopTextLanguagesEnabled ? { pendingOnly: true } : {}),
      operationId: crypto.randomUUID(),
    };
    try {
      pending.current = payload;
      await createDesktopClient({ desktopCall }).markTextLanguage(sessionId, payload);
      pending.current = null;
      setUnknown(false);
      setVisible(false);
      setRequest(null);
      try {
        await live.current.refresh();
      } catch {
        toast.showToast(t(locale, 'app.desktopTranscription.commandRefreshFailed'), 'error', 0);
      }
    } catch (caught) {
      if (caught instanceof Error && caught.message === 'edit outcome is unknown') setUnknown(true);
      else {
        pending.current = null;
        setUnknown(false);
        setError('app.desktopTranscription.languageStale');
      }
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  return {
    open,
    paint(
      unitId: string,
      textLayerId: string | undefined,
      ranges: TextLanguageRange[] | undefined,
      before: (ids: readonly string[], go: () => void) => void,
    ) {
      return {
        languageRanges: (ranges ?? []).map((r) => ({
          ...r,
          label: r.languageId
            ? (shown.get(r.languageId) ?? paths.get(r.languageId)?.path ?? r.languageId)
            : t(input.locale, 'app.desktopTranscription.languageReview'),
        })),
        ...(textLayerId && (featureFlags.desktopTextLanguagesEnabled || ranges?.length)
          ? {
              onOpenLanguages: () =>
                before(
                  [unitId],
                  () =>
                    void open(
                      unitId,
                      textLayerId,
                      ranges?.some((r) => r.state === 'pending') === true,
                    ),
                ),
            }
          : {}),
      };
    },
    items(
      unitId: string,
      textLayerId: string,
      ranges: TextLanguageRange[],
      selection: FormTextSelection | undefined,
      anchor: HTMLElement | undefined,
      before: (go: () => void) => void,
    ): ContextMenuItem[] {
      const out: ContextMenuItem[] = [];
      if (featureFlags.desktopTextLanguagesEnabled && !input.readOnly)
        out.push({
          label: t(input.locale, 'app.desktopTranscription.languageMark'),
          disabled: !selection,
          onClick: () => before(() => void open(unitId, textLayerId, false, selection, anchor)),
        });
      if (ranges.length)
        out.push({
          label: t(
            input.locale,
            ranges.some((r) => r.state === 'pending')
              ? 'app.desktopTranscription.languageReview'
              : 'app.desktopTranscription.languageDetails',
          ),
          onClick: () =>
            before(
              () =>
                void open(
                  unitId,
                  textLayerId,
                  ranges.some((r) => r.state === 'pending'),
                  undefined,
                  anchor,
                ),
            ),
        });
      return out;
    },
    dialog:
      visible &&
      request &&
      request.sessionId === input.sessionId &&
      request.manuscriptId === input.manuscriptId ? (
        <DesktopTextLanguageDialog
          key={request.revision}
          reselect={request.reselect}
          locale={input.locale}
          state={request.state}
          {...(request.selection ? { selection: request.selection } : {})}
          {...(request.anchor ? { returnFocus: request.anchor } : {})}
          members={request.members}
          pendingOnly={!featureFlags.desktopTextLanguagesEnabled}
          review={request.review}
          readOnly={
            input.readOnly === true ||
            (!request.review && !request.selection) ||
            (!featureFlags.desktopTextLanguagesEnabled && !request.review)
          }
          busy={busy}
          unknown={unknown}
          error={error}
          onReload={() => void recheck()}
          onClose={() => {
            flight.current++;
            setVisible(false);
          }}
          onSubmit={(start, end, language) => void submit(start, end, language)}
        />
      ) : null,
  };
}
