import { defaultRangeExtractor, useVirtualizer } from '@tanstack/react-virtual';
import { useRef, useState } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import type { DesktopPlaybackUnit } from './useDesktopTranscriptionMediaController';

export interface PendingPlacement {
  index: number;
  count: number;
  before: number;
  after: number;
  measure: (node: HTMLLIElement | null) => void;
}

export function usePendingWindow(
  units: readonly DesktopPlaybackUnit[],
  primary: string | undefined,
  editing: string | undefined,
  entry: string | undefined,
) {
  const list = useRef<HTMLOListElement>(null);
  const [focused, setFocused] = useState<string>();
  const enabled = featureFlags.desktopPendingVirtualizationEnabled && units.length > 100;
  const virtual = useVirtualizer<HTMLOListElement, HTMLLIElement>({
    enabled,
    count: enabled ? units.length : 0,
    getScrollElement: () => list.current,
    getItemKey: (index) => units[index]!.id,
    estimateSize: () => 52,
    initialRect: { width: 800, height: 280 },
    overscan: 6,
    rangeExtractor: (range) => {
      const indexes = new Set(defaultRangeExtractor(range));
      // An extended selection can span the entire manuscript. Only keep its
      // keyboard endpoint and the actual interactive rows in the document.
      for (const id of [primary, editing, entry, focused]) {
        if (!id) continue;
        const index = units.findIndex((unit) => unit.id === id);
        if (index >= 0) indexes.add(index);
      }
      return [...indexes].sort((a, b) => a - b);
    },
  });
  const items = enabled ? virtual.getVirtualItems() : [];
  const total = enabled ? virtual.getTotalSize() : 0;
  // Use gaps between measured rows. A retained editor may be thousands of
  // rows away from the viewport and must stay the same DOM node.
  const rows = enabled
    ? items.map(({ index, start, end }, i) => ({
        unit: units[index]!,
        placement: {
          index,
          count: units.length,
          measure: virtual.measureElement,
          before: Math.max(0, start - (items[i - 1]?.end ?? 0)),
          after: i === items.length - 1 ? Math.max(0, total - end) : 0,
        },
      }))
    : units.map((unit) => ({ unit, placement: undefined }));
  return { list, rows, track: enabled ? setFocused : undefined };
}
