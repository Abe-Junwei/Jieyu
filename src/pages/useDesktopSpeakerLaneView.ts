import { useEffect, useMemo, useRef, useState } from 'react';
import {
  layoutSpeakerLane,
  readLaneModes,
  readMode,
  writeMode,
  type SpeakerLaneMode,
} from './desktopSpeakerLanes';

type Unit = { id: string; startMs: number | null; endMs: number | null; speakerId: string | null };

/** Machine-local modes and ephemeral overlap windows. Neither window state nor cycles are saved. */
export function useDesktopSpeakerLaneView(input: {
  sessionId: string | null;
  manuscriptId: string | null;
  layers: readonly { id: string; contentType?: string; units: readonly Unit[] }[] | undefined;
  locks: Readonly<Record<string, Readonly<Record<string, number>>>>;
  selectUnit: (unit: { id: string; startTime: number; endTime: number }) => void;
  beforeMetadata?: ((unitIds: readonly string[], go: () => void) => void) | undefined;
}) {
  const [modes, setModes] = useState<Record<string, SpeakerLaneMode>>({});
  const [cycles, setCycles] = useState<Record<string, number>>({});
  const [windows, setWindows] = useState<Record<string, string[]>>({});
  const latest = useRef(input);
  latest.current = input;
  useEffect(() => {
    setModes(input.manuscriptId === null ? {} : readLaneModes(readMode(input.manuscriptId)));
    setCycles({});
    setWindows({});
  }, [input.manuscriptId, input.sessionId]);
  const layouts = useMemo(
    () =>
      new Map(
        (input.layers ?? [])
          .filter((layer) => layer.contentType !== 'point')
          .map((layer) => [
            layer.id,
            layoutSpeakerLane(
              layer.units.flatMap((unit) =>
                unit.startMs === null || unit.endMs === null
                  ? []
                  : [
                      {
                        id: unit.id,
                        startTime: unit.startMs / 1000,
                        endTime: unit.endMs / 1000,
                        speakerId: unit.speakerId,
                      },
                    ],
              ),
              modes[layer.id] ?? 'single',
              input.locks[layer.id] ?? {},
              cycles,
              windows[layer.id] ?? [],
            ),
          ]),
      ),
    [input.layers, input.locks, modes, cycles, windows],
  );
  const guarded = (unitId: string, go: () => void) => {
    const current = latest.current;
    const apply = () => {
      if (
        latest.current.sessionId !== current.sessionId ||
        latest.current.manuscriptId !== current.manuscriptId
      )
        return;
      go();
    };
    if (current.beforeMetadata) current.beforeMetadata([unitId], apply);
    else apply();
  };
  return {
    modes,
    layouts,
    setMode: (layerId: string, mode: SpeakerLaneMode) => {
      setWindows((current) => ({ ...current, [layerId]: [] }));
      setModes((current) => {
        const next = { ...current, [layerId]: mode };
        if (input.manuscriptId !== null) writeMode(input.manuscriptId, JSON.stringify(next));
        return next;
      });
    },
    cycle: (layerId: string, unitId: string) => {
      const card = layouts.get(layerId)?.cards.get(unitId);
      const key = card?.cycleGroupId;
      const unit = input.layers
        ?.find((layer) => layer.id === layerId)
        ?.units.find((unit) => unit.id === card?.nextUnitId);
      if (!key || unit?.startMs == null || unit.endMs == null) return;
      const selected = { id: unit.id, startTime: unit.startMs / 1000, endTime: unit.endMs / 1000 };
      guarded(unitId, () => {
        setCycles((current) => ({ ...current, [key]: (current[key] ?? 0) + 1 }));
        latest.current.selectUnit(selected);
      });
    },
    toggleWindow: (layerId: string, unitId: string) => {
      const key = layouts.get(layerId)?.cards.get(unitId)?.cycleGroupId;
      if (!key) return;
      guarded(unitId, () =>
        setWindows((current) => {
          const groups = current[layerId] ?? [];
          return {
            ...current,
            [layerId]: groups.includes(key)
              ? groups.filter((group) => group !== key)
              : [...groups, key],
          };
        }),
      );
    },
  };
}
