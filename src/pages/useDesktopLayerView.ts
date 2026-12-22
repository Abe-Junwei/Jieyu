import { readViewPreference as read, saveViewPreference as write } from './desktopViewPreferences';
import { useUiFontScaleRuntime } from '../hooks/ui/useUiFontScaleRuntime';
import { desktopWaveGeometry } from './desktopWaveGeometry';
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { emptyFold, parseFold, toggleIn, type LayerFold } from './desktopTranscriptionLayerTree';

const FOLD_KEY = 'jieyu.desktop.layerFold.';
const HEADER_KEY = 'jieyu.desktop.layerHeaderFolded.';
const COMPACT_KEY = 'jieyu.desktop.segmentCompact';

/** Layer fold and header fold: a local per-manuscript view preference, never written to the project. */
export function useDesktopLayerView(manuscriptId: string | null, locale = 'en-US') {
  const { uiFontScale } = useUiFontScaleRuntime(locale);
  // Preserve the full layer header when at least 640 logical pixels remain.
  const foldBelow = Math.round(640 * Math.max(1, uiFontScale));
  const [fold, setFold] = useState<LayerFold>(emptyFold);
  const [headerFolded, setHeaderFolded] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const [temporaryOpen, setTemporaryOpen] = useState(false);
  const [workspace, setWorkspace] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (!workspace) return;
    setTemporaryOpen(false);
    const measure = (width: number) => {
      if (width <= 0) return;
      const folded = width < foldBelow;
      setNarrow(folded);
      if (!folded) setTemporaryOpen(false);
    };
    measure(workspace.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) measure(entry.contentRect.width);
    });
    observer.observe(workspace);
    return () => observer.disconnect();
  }, [workspace, manuscriptId, foldBelow]);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    setFold(manuscriptId === null ? emptyFold() : parseFold(read(FOLD_KEY + manuscriptId)));
    setHeaderFolded(manuscriptId === null ? false : read(HEADER_KEY + manuscriptId) === '1');
    setCompact(read(COMPACT_KEY) === '1');
  }, [manuscriptId]);
  const update = useCallback(
    (next: LayerFold) => {
      setFold(next);
      if (manuscriptId !== null) write(FOLD_KEY + manuscriptId, JSON.stringify(next));
    },
    [manuscriptId],
  );
  const toggleGroup = useCallback(
    (layerId: string) => update({ ...fold, groups: toggleIn(fold.groups, layerId) }),
    [fold, update],
  );
  const toggleRow = useCallback(
    (layerId: string) => update({ ...fold, rows: toggleIn(fold.rows, layerId) }),
    [fold, update],
  );
  const toggleHeader = useCallback(() => {
    if (narrow) {
      setTemporaryOpen((open) => !open);
      return;
    }
    const next = !headerFolded;
    setHeaderFolded(next);
    if (manuscriptId !== null) write(HEADER_KEY + manuscriptId, next ? '1' : '0');
  }, [headerFolded, manuscriptId, narrow]);
  const reveal = useCallback(
    (hostIds: readonly string[]) => {
      if (hostIds.length === 0) return;
      const open = new Set(hostIds);
      const groups = fold.groups.filter((id) => !open.has(id));
      if (groups.length === fold.groups.length) return;
      update({ ...fold, groups });
    },
    [fold, update],
  );
  const toggleCompact = useCallback(() => {
    setCompact(!compact);
    write(COMPACT_KEY, compact ? '0' : '1');
  }, [compact]);
  return {
    fold,
    setWorkspace,
    waveformHeight: desktopWaveGeometry(uiFontScale).height,
    headerFolded: narrow ? !temporaryOpen : headerFolded,
    compact,
    toggleGroup,
    toggleRow,
    toggleHeader,
    toggleCompact,
    reveal,
  };
}

export type DesktopLayerView = ReturnType<typeof useDesktopLayerView>;
