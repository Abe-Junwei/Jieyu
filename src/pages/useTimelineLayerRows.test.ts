/** @vitest-environment jsdom */
import { renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { buildLayerTree } from './desktopTranscriptionLayerTree';
import { useTimelineLayerRows } from './useTimelineLayerRows';

it('reuses stable placements but reprojects shared spans after a host edit or a layer switch', () => {
  const unit = { id: 'seg', text: 'source', startMs: 1000, endMs: 2000 };
  const host = { id: 'host', name: {}, tierType: 'time-aligned', units: [unit] };
  const child = {
    id: 'child',
    name: {},
    tierType: 'symbolic-association',
    units: [{ ...unit, text: 'derived', startMs: 0, endMs: 50 }],
  };
  const layers = [host, child];
  const tree = buildLayerTree(
    layers,
    [{ layerId: child.id, hostLayerId: host.id, isPreferred: true, sortOrder: 0 }],
    { groups: [], rows: [] },
  );
  const initialProps = { layers, tree, mainLayerId: host.id, duration: 10 };
  const { result, rerender } = renderHook(useTimelineLayerRows, { initialProps });
  const before = result.current;
  const derived = () => result.current.find((item) => item.layer === child)!.units;
  expect(derived()[0]).toMatchObject({ text: 'derived', startTime: 1, endTime: 2 });
  rerender({ ...initialProps });
  expect(result.current).toBe(before);
  rerender({ ...initialProps, layers: [{ ...host, units: [{ ...unit, endMs: 3000 }] }, child] });
  expect(derived()[0]).toMatchObject({ text: 'derived', startTime: 1, endTime: 3 });
  rerender({ ...initialProps, mainLayerId: child.id });
  expect(derived()).toEqual([]);
  expect(result.current.find((item) => item.layer === host)?.units[0]?.text).toBe('source');
});
