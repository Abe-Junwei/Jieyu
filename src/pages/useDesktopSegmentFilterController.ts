import type {
  ContentNote,
  DesktopProjectRead,
  UnitViewScope,
} from '../app/desktopProjectReadPageAccess';
import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { desktopQueryKeys } from '../desktop/desktopQueryKeys';
import { useLocale } from '../i18n';
import {
  createTranscriptionViewHost,
  type TranscriptionViewContext,
} from './desktopTranscriptionViewHost';
import {
  filterSegments,
  projectSegmentTracks,
  segmentCriteriaActive,
  segmentFilterModel,
  segmentFilterNotes,
  recipientSegmentCounts,
  speakerSegmentCounts,
  visibleSegmentLayerIds,
  type SegmentFilterCriteria,
  type SegmentFilterNote,
  type SegmentFilterResult,
} from './desktopSegmentFilter';
import type { SpeakerFilterIds } from './desktopTranscriptionSpeakerFilter';

const EMPTY: SegmentFilterCriteria = {
  layers: null,
  query: '',
  speakers: null,
  certainty: null,
  notes: null,
};

type NotesStatus = 'loading' | 'error' | 'ready';

interface Frozen {
  key: string;
  criteriaJson: string;
  ids: readonly string[];
}

interface Live extends TranscriptionViewContext {
  epoch: number;
  criteria: SegmentFilterCriteria;
  source: DesktopProjectRead | null;
  notes: readonly SegmentFilterNote[];
  notesStatus: NotesStatus;
}

/** Local criteria and a frozen unit snapshot. The read model stays complete. */
export function useDesktopSegmentFilterController(rawHost: DesktopReadHost | null) {
  const locale = useLocale();
  const [ui, setUi] = useState({
    epoch: -1,
    criteria: EMPTY,
    sessionId: null as string | null,
    manuscriptId: null as string | null,
  });
  const frozen = useRef<Frozen | null>(null);
  const leaveRef = useRef<(go: () => void) => void>((go) => go());
  const cache = useRef<{ signature: string; source: DesktopProjectRead | null; view: View } | null>(
    null,
  );
  const live = useRef<Live>({
    key: '',
    revision: 0,
    scope: null,
    locale,
    epoch: 0,
    criteria: EMPTY,
    source: null,
    notes: [],
    notesStatus: 'loading',
  });
  const notesRetry = useRef<() => Promise<unknown>>(() => Promise.resolve());
  const desktopCall = rawHost?.desktopCall;
  const notesQuery = useQuery({
    queryKey: [...desktopQueryKeys.unitNotes(ui.sessionId ?? '', ui.manuscriptId), 'transcription'],
    enabled: ui.sessionId !== null && ui.manuscriptId !== null && desktopCall !== undefined,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async () =>
      (await desktopCall!(ui.sessionId!, 'notes.list', {
        manuscriptId: ui.manuscriptId,
      })) as ContentNote[],
  });
  const notesStatus: NotesStatus = notesQuery.isError
    ? 'error'
    : notesQuery.isSuccess
      ? 'ready'
      : 'loading';
  const host = useMemo(
    () => (rawHost === null ? null : createTranscriptionViewHost(rawHost, () => live.current)),
    [rawHost],
  );
  live.current.locale = locale;
  live.current.notesStatus = notesStatus;
  live.current.notes = notesQuery.data === undefined ? [] : segmentFilterNotes(notesQuery.data);

  function evaluate(): View {
    const state = live.current;
    const source = state.source;
    const criteria = state.criteria;
    const criteriaJson = JSON.stringify(criteria);
    const kept =
      frozen.current !== null &&
      frozen.current.key === state.key &&
      frozen.current.criteriaJson === criteriaJson
        ? frozen.current.ids
        : undefined;
    const noteBlocked =
      (criteria.notes?.length ?? 0) > 0 && state.notesStatus !== 'ready' && kept === undefined;
    const active = source !== null && segmentCriteriaActive(criteria) && !noteBlocked;
    const read = source === null ? null : segmentFilterModel(source, []);
    const result =
      read === null
        ? null
        : filterSegments({
            ...read,
            notes: state.notes,
            criteria: active ? criteria : EMPTY,
            ...(active && kept !== undefined ? { snapshot: kept } : {}),
          });
    if (!active) frozen.current = null;
    else if (kept === undefined && result !== null)
      frozen.current = { key: state.key, criteriaJson, ids: result.matchedUnitIds };
    const snapshot = active ? (frozen.current?.ids ?? null) : null;
    const shown =
      active && result?.shownUnitIds !== null && result?.shownUnitIds !== undefined
        ? new Set(result.shownUnitIds)
        : null;
    const manuscriptId = source?.manuscriptId ?? null;
    const scope: UnitViewScope | null =
      manuscriptId === null
        ? null
        : snapshot === null
          ? { kind: 'all', manuscriptId }
          : { kind: 'units', manuscriptId, unitIds: [...snapshot] };
    state.scope = scope;
    if (shown === null) delete state.visibleUnitIds;
    else state.visibleUnitIds = shown;
    const model =
      source === null || shown === null
        ? source
        : {
            ...source,
            units: source.units.filter((unit) => shown.has(unit.id)),
            layers: projectSegmentTracks(
              source.layers,
              shown,
              read === null
                ? null
                : visibleSegmentLayerIds({
                    layers: read.layers,
                    criteriaLayers: criteria.layers,
                  }),
            ),
          };
    return {
      source,
      model,
      criteria,
      ids: criteria.speakers,
      revision: state.revision,
      applied: active,
      notesStatus: state.notesStatus,
      matchedUnitIds: active && result !== null ? result.matchedUnitIds : [],
      snapshot,
      result,
      recipientCounts: read === null ? new Map() : recipientSegmentCounts(read),
      speakerCounts: read === null ? new Map() : speakerSegmentCounts(read),
    };
  }

  function publish(criteria: SegmentFilterCriteria) {
    frozen.current = null;
    live.current = { ...live.current, criteria, revision: live.current.revision + 1 };
    const view = evaluate();
    cache.current = null;
    setUi((current) => ({ ...current, epoch: live.current.epoch, criteria }));
    return view;
  }

  function commit(criteria: SegmentFilterCriteria, immediate = false) {
    const seen = { key: live.current.key, epoch: live.current.epoch };
    const go = () => {
      if (live.current.key !== seen.key || live.current.epoch !== seen.epoch) return;
      publish(criteria);
    };
    if (immediate) go();
    else leaveRef.current(go);
  }

  const actions = useRef({
    toggle(id: string | null) {
      const speakers = live.current.criteria.speakers ?? [];
      const next = speakers.includes(id)
        ? speakers.filter((speaker) => speaker !== id)
        : [...speakers, id];
      commit({ ...live.current.criteria, speakers: next.length === 0 ? null : next });
    },
    clear() {
      commit(EMPTY);
    },
    fromParticipant(id: string, spoken: boolean) {
      commit({ ...EMPTY, ...(spoken ? { speakers: [id] } : { recipients: [id] }) }, true);
    },
    clearForStructure() {
      commit(EMPTY, true);
    },
    refresh() {
      commit(live.current.criteria);
    },
    setCriteria(criteria: SegmentFilterCriteria) {
      commit(criteria);
    },
    retryNotes() {
      return notesRetry.current();
    },
  }).current;
  notesRetry.current = () => notesQuery.refetch();

  function project(sessionId: string | null, source: DesktopProjectRead | null): View {
    const manuscriptId = source?.manuscriptId ?? null;
    const session = sessionId ?? null;
    if (ui.sessionId !== session || ui.manuscriptId !== manuscriptId)
      setUi((current) => ({ ...current, sessionId: session, manuscriptId }));
    const key = `${session ?? ''}/${manuscriptId ?? ''}`;
    if (key !== live.current.key) {
      frozen.current = null;
      live.current = {
        ...live.current,
        key,
        epoch: live.current.epoch + 1,
        revision: live.current.revision + 1,
        criteria: EMPTY,
      };
    } else live.current.criteria = ui.epoch === live.current.epoch ? ui.criteria : EMPTY;
    live.current.source = source;
    const signature = `${key}/${live.current.revision}/${JSON.stringify(live.current.criteria)}/${notesStatus}/${notesQuery.dataUpdatedAt}`;
    if (cache.current?.signature === signature && cache.current.source === source)
      return cache.current.view;
    const view = evaluate();
    cache.current = { signature, source, view };
    return view;
  }

  return { host, project, leaveRef, enabled: true, ...actions };
}

interface View {
  source: DesktopProjectRead | null;
  model: DesktopProjectRead | null;
  criteria: SegmentFilterCriteria;
  ids: SpeakerFilterIds;
  revision: number;
  applied: boolean;
  notesStatus: NotesStatus;
  matchedUnitIds: readonly string[];
  snapshot: readonly string[] | null;
  result: SegmentFilterResult | null;
  recipientCounts: ReadonlyMap<string | null, number>;
  speakerCounts: ReadonlyMap<string | null, number>;
}
