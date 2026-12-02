import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { getTranscriptionPlaybackClockSnapshot } from '../hooks/transcription/transcriptionPlaybackClock';

type SelectableUnit = { id: string; startTime: number; endTime?: number };
export type SelectionModifiers = { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean };

export function useDesktopTranscriptionSelectionController(
  locateUnitId: string | null,
  scope?: { key: string; unitIds: readonly string[] },
) {
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(locateUnitId);
  const [extraIds, setExtraIds] = useState<readonly string[]>([]);
  const seekToRef = useRef<(time: number) => void>(() => undefined);
  const anchor = useRef<string | null>(locateUnitId);
  const selectUnit = useCallback(
    (
      unit: SelectableUnit,
      modifiers?: SelectionModifiers,
      ordered: readonly SelectableUnit[] = [],
      seek = true,
    ) => {
      const rowIds = ordered.length === 0 ? null : new Set(ordered.map((item) => item.id));
      const selected = (selectedUnitId === null ? [] : [selectedUnitId, ...extraIds]).filter(
        (id) => rowIds === null || rowIds.has(id),
      );
      if (rowIds !== null && anchor.current !== null && !rowIds.has(anchor.current))
        anchor.current = null;
      let next = [unit.id];
      if (modifiers?.shiftKey && anchor.current !== null) {
        const from = ordered.findIndex((item) => item.id === anchor.current);
        const to = ordered.findIndex((item) => item.id === unit.id);
        if (from >= 0 && to >= 0)
          next = ordered.slice(Math.min(from, to), Math.max(from, to) + 1).map((item) => item.id);
      } else if (modifiers?.metaKey || modifiers?.ctrlKey) {
        next = selected.includes(unit.id)
          ? selected.filter((id) => id !== unit.id)
          : [...selected, unit.id];
        anchor.current = unit.id;
      } else anchor.current = unit.id;
      setSelectedUnitId(next[0] ?? null);
      setExtraIds(next.slice(1));
      const time = getTranscriptionPlaybackClockSnapshot();
      if (seek && (unit.endTime === undefined || time < unit.startTime || time >= unit.endTime)) {
        seekToRef.current(unit.startTime);
      }
    },
    [selectedUnitId, extraIds],
  );
  /** A box select: the first unit is the primary (edges, keys), the rest are highlighted too. */
  const selectUnits = useCallback((units: readonly SelectableUnit[]) => {
    const [first, ...rest] = units;
    if (!first) return;
    anchor.current = first.id;
    setSelectedUnitId(first.id);
    setExtraIds(rest.map((unit) => unit.id));
    seekToRef.current(first.startTime);
  }, []);
  const clearSelection = useCallback(() => {
    anchor.current = null;
    setSelectedUnitId(null);
    setExtraIds([]);
  }, []);
  const selectedUnitIds = useMemo(
    () => (selectedUnitId === null ? extraIds : [selectedUnitId, ...extraIds]),
    [selectedUnitId, extraIds],
  );
  const selectedRef = useRef(selectedUnitIds);
  selectedRef.current = selectedUnitIds;
  const priorScope = useRef(scope?.key);
  const scopeKey = scope?.key;
  const validIds = scope === undefined ? null : JSON.stringify(scope.unitIds);
  useEffect(() => {
    if (validIds === null) return;
    const valid = new Set<string>(JSON.parse(validIds));
    const sameScope = priorScope.current === undefined || priorScope.current === scopeKey;
    const next = sameScope ? selectedRef.current.filter((id) => valid.has(id)) : [];
    priorScope.current = scopeKey;
    if (
      next.length === selectedRef.current.length &&
      next.every((id, index) => id === selectedRef.current[index])
    )
      return;
    setSelectedUnitId(next[0] ?? null);
    setExtraIds(next.slice(1));
    if (anchor.current !== null && !next.includes(anchor.current)) anchor.current = null;
  }, [scopeKey, validIds]);
  return {
    selectedUnitId,
    selectedUnitIds,
    selectUnit,
    selectUnits,
    clearSelection,
    seekToRef,
    contextUnit(unit: SelectableUnit) {
      if (selectedRef.current.includes(unit.id)) return [...selectedRef.current];
      selectUnit(unit);
      return [unit.id];
    },
  };
}
