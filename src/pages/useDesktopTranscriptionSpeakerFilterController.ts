import type { UnitViewScope } from '../app/desktopProjectReadPageAccess';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { DesktopProjectRead } from '../app/desktopProjectReadPageAccess';
import { featureFlags } from '../ai/config/featureFlags';
import { useLocale } from '../i18n';
import {
  createTranscriptionViewHost,
  type TranscriptionViewContext,
} from './desktopTranscriptionViewHost';
import { projectSpeakerView, type SpeakerFilterIds } from './desktopTranscriptionSpeakerFilter';

function scopeOf(
  manuscriptId: string | null | undefined,
  ids: SpeakerFilterIds,
): UnitViewScope | null {
  return !manuscriptId
    ? null
    : ids === null
      ? { kind: 'all', manuscriptId }
      : {
          kind: 'speakers',
          manuscriptId,
          speakerIds: ids.filter((id): id is string => id !== null).sort(),
          includeUnassigned: ids.includes(null),
        };
}
/** Local view only. The read model stays complete; writes use the same stable protected host. */
export function useDesktopTranscriptionSpeakerFilterController(rawHost: DesktopReadHost | null) {
  const locale = useLocale();
  const [choice, setChoice] = useState<{ epoch: number; ids: SpeakerFilterIds }>({
    epoch: -1,
    ids: null,
  });
  const live = useRef<TranscriptionViewContext & { epoch: number; ids: SpeakerFilterIds }>({
    key: '',
    revision: 0,
    scope: null,
    locale,
    epoch: 0,
    ids: null,
  });
  const cache = useRef<{
    source: DesktopProjectRead | null;
    ids: SpeakerFilterIds;
    revision: number;
    model: DesktopProjectRead | null;
    visibleUnitIds: ReadonlySet<string>;
  } | null>(null);
  const leaveRef = useRef<(go: () => void) => void>((go) => go());
  const host = useMemo(
    () =>
      !featureFlags.desktopTranscriptionBatchEditingEnabled || rawHost === null
        ? rawHost
        : createTranscriptionViewHost(rawHost, () => live.current),
    [rawHost],
  );
  const apply = useCallback(
    (
      change: SpeakerFilterIds | ((ids: SpeakerFilterIds) => SpeakerFilterIds),
      preserveDraft = false,
    ) => {
      const seen = live.current;
      const go = () => {
        if (live.current.key !== seen.key || live.current.epoch !== seen.epoch) return;
        const ids = typeof change === 'function' ? change(live.current.ids) : change;
        const source = cache.current?.source ?? null;
        const model = source === null ? null : projectSpeakerView(source, ids);
        live.current = {
          ...live.current,
          ids,
          scope: scopeOf(source?.manuscriptId, ids),
          visibleUnitIds: new Set(
            model?.layers.flatMap((layer) => layer.units.map((unit) => unit.id)) ?? [],
          ),
          revision: live.current.revision + 1,
        };
        setChoice({ epoch: live.current.epoch, ids });
      };
      if (preserveDraft) go();
      else leaveRef.current(go);
    },
    [],
  );
  const toggle = useCallback(
    (id: string | null) =>
      apply((current) => {
        const ids = current ?? [];
        const next = ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id];
        return next.length === 0 ? null : next;
      }),
    [apply],
  );
  const clear = useCallback(() => apply(null), [apply]);
  const clearForStructure = useCallback(() => apply(null, true), [apply]);
  function project(sessionId: string | null, source: DesktopProjectRead | null) {
    const key = `${sessionId ?? ''}/${source?.manuscriptId ?? ''}`;
    if (key !== live.current.key)
      live.current = {
        ...live.current,
        key,
        revision: live.current.revision + 1,
        epoch: live.current.epoch + 1,
        ids: null,
      };
    const ids =
      featureFlags.desktopTranscriptionBatchEditingEnabled && choice.epoch === live.current.epoch
        ? choice.ids
        : null;
    const revision = live.current.revision;
    if (
      !cache.current ||
      cache.current.source !== source ||
      cache.current.ids !== ids ||
      cache.current.revision !== revision
    ) {
      const model = source === null ? null : projectSpeakerView(source, ids);
      cache.current = {
        source,
        ids,
        revision,
        model,
        visibleUnitIds: new Set(
          model?.layers.flatMap((layer) => layer.units.map((unit) => unit.id)) ?? [],
        ),
      };
    }
    live.current = {
      ...live.current,
      ids,
      locale,
      visibleUnitIds: cache.current.visibleUnitIds,
      scope: scopeOf(source?.manuscriptId, ids),
    };
    return cache.current;
  }
  return {
    host,
    project,
    toggle,
    clear,
    clearForStructure,
    leaveRef,
    enabled: featureFlags.desktopTranscriptionBatchEditingEnabled,
  };
}
