/** @vitest-environment jsdom */
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import { createDesktopClient } from '../db/desktop/client';
import type { ContentNote, DesktopProjectRead } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { useDesktopSegmentFilterController } from './useDesktopSegmentFilterController';

const bare: DesktopProjectRead = {
  manuscripts: [],
  manuscriptId: 'a',
  layerId: null,
  units: [],
  layers: [],
  links: [],
  audioUrl: null,
};

function notedModel(): DesktopProjectRead {
  const units = [
    {
      id: 'noted',
      layerId: 'main',
      textLayerId: 'main',
      speakerId: null,
      parentUnitId: null,
      text: 'noted',
      textId: 't-noted',
      selfCertainty: null,
      sortOrder: 0,
      startMs: 0,
      endMs: 1000,
      createdAt: '',
      updatedAt: '',
      draftText: null,
      confidence: null,
      skipProcessing: false,
    },
    {
      id: 'plain',
      layerId: 'main',
      textLayerId: 'main',
      speakerId: null,
      parentUnitId: null,
      text: 'plain',
      textId: 't-plain',
      selfCertainty: null,
      sortOrder: 1,
      startMs: 1000,
      endMs: 2000,
      createdAt: '',
      updatedAt: '',
      draftText: null,
      confidence: null,
      skipProcessing: false,
    },
  ];
  return {
    manuscripts: [],
    manuscriptId: 'm',
    layerId: 'main',
    audioUrl: null,
    links: [],
    units,
    layers: [
      {
        id: 'main',
        manuscriptId: 'm',
        key: 'tx',
        name: { und: '转写' },
        tierType: 'time-aligned',
        contentType: 'transcription',
        languageId: null,
        orthographyId: null,
        orthographyName: null,
        orthographyScriptTag: null,
        parentId: null,
        modality: 'text',
        sortOrder: 0,
        laneHeight: null,
        displayFont: null,
        displayFontSize: null,
        displayBold: false,
        displayItalic: false,
        createdAt: '',
        updatedAt: '',
        units,
        points: [],
      },
    ],
  };
}

function people(rows: readonly { id: string; speakerId: string }[]): DesktopProjectRead {
  const units = rows.map((row, index) => ({
    id: row.id,
    layerId: 'main',
    textLayerId: 'main',
    speakerId: row.speakerId,
    parentUnitId: null,
    text: row.id,
    textId: `t-${row.id}`,
    selfCertainty: null,
    sortOrder: index,
    startMs: index * 1000,
    endMs: index * 1000 + 1000,
    createdAt: '',
    updatedAt: '',
    draftText: null,
    confidence: null,
    skipProcessing: false,
  }));
  const base = notedModel();
  return {
    ...base,
    units,
    layers: base.layers.map((layer) => ({ ...layer, units })),
  };
}

const unitNote = {
  anchorKind: 'unit',
  unitId: 'noted',
  unitTextId: null,
  attachment: 'active',
} as ContentNote;

function hostFor(load: () => Promise<ContentNote[]>): DesktopReadHost {
  return {
    desktopCall: async (_sessionId: string, method: string) =>
      method === 'notes.list' ? load() : [],
  } as unknown as DesktopReadHost;
}

function renderFilter(host: DesktopReadHost | null = null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(
    ({ model }: { model: DesktopProjectRead }) => {
      const filter = useDesktopSegmentFilterController(host);
      return { filter, view: filter.project('s', model) };
    },
    { wrapper, initialProps: { model: bare } },
  );
}

it('keeps empty tracks for an all-layer search and drops other layers for one independent layer', () => {
  const base = notedModel();
  const main = base.layers[0]!;
  const sound = {
    ...main.units[0]!,
    id: 'sound',
    layerId: 'ipa',
    textLayerId: 'ipa',
    text: 'ŋa',
    textId: 't-sound',
  };
  const ipa = {
    ...main,
    id: 'ipa',
    key: 'ipa',
    name: { und: '国际音标' },
    sortOrder: 2,
    units: [sound],
    points: [],
  };
  const { result, rerender } = renderFilter();
  rerender({
    model: { ...base, units: [...main.units, sound], layers: [main, ipa] },
  });
  act(() =>
    result.current.filter.setCriteria({
      layers: null,
      query: 'plain',
      speakers: null,
      certainty: null,
      notes: null,
    }),
  );
  expect(result.current.view.model?.layers.map((layer) => layer.id)).toEqual(['main', 'ipa']);
  expect(result.current.view.model?.layers.find((layer) => layer.id === 'ipa')?.units).toEqual([]);
  act(() =>
    result.current.filter.setCriteria({
      layers: ['ipa'],
      query: '',
      speakers: null,
      certainty: null,
      notes: null,
    }),
  );
  expect(result.current.view.model?.layers.map((layer) => layer.id)).toEqual(['ipa']);
  expect(result.current.view.model?.layers[0]?.units.map((unit) => unit.id)).toEqual(['sound']);
  const snapshot = result.current.view.snapshot;
  rerender({ model: { ...base, layerId: 'ipa', units: [sound], layers: [main, ipa] } });
  expect(result.current.view.model?.layers.map((layer) => layer.id)).toEqual(['ipa']);
  expect(result.current.view.model?.units.map((unit) => unit.id)).toEqual(['sound']);
  expect(result.current.view.snapshot).toEqual(snapshot);
  act(() => result.current.filter.refresh());
  expect(result.current.view.model?.layers.map((layer) => layer.id)).toEqual(['ipa']);
  expect(result.current.view.snapshot).toEqual(['sound']);
});

it('resets filters on each manuscript transition, including returning to the previous manuscript', () => {
  const other = { ...bare, manuscriptId: 'b' };
  const { result, rerender } = renderFilter();
  act(() => result.current.filter.toggle('speaker'));
  expect(result.current.view.ids).toEqual(['speaker']);
  rerender({ model: other });
  expect(result.current.view.ids).toBeNull();
  expect(result.current.view.snapshot).toBeNull();
  rerender({ model: bare });
  expect(result.current.view.ids).toBeNull();
});

it('keeps rapid toggles and exposes the new view revision before queued writes can start', () => {
  const { result } = renderFilter();
  const revision = result.current.view.revision;
  act(() => {
    result.current.filter.toggle('alpha');
    result.current.filter.toggle('beta');
  });
  expect(result.current.view.ids).toEqual(['alpha', 'beta']);
  expect(result.current.view.revision).toBeGreaterThan(revision);
  expect(result.current.view.snapshot).toEqual([]);
  act(() => result.current.filter.clear());
  expect(result.current.view.ids).toBeNull();
  expect(result.current.view.snapshot).toBeNull();
});

it('does not freeze while notes are still loading, then freezes once they arrive', async () => {
  let release: (notes: ContentNote[]) => void = () => {};
  const pending = new Promise<ContentNote[]>((resolve) => {
    release = resolve;
  });
  const { result, rerender } = renderFilter(hostFor(() => pending));
  const model = notedModel();
  rerender({ model });
  act(() =>
    result.current.filter.setCriteria({
      layers: null,
      query: '',
      speakers: null,
      certainty: null,
      notes: ['absent'],
    }),
  );
  expect(result.current.view.notesStatus).toBe('loading');
  expect(result.current.view.snapshot).toBeNull();
  expect(result.current.view.matchedUnitIds).toEqual([]);
  release([unitNote]);
  await waitFor(() => expect(result.current.view.snapshot).toEqual(['plain']));
  expect(result.current.view.matchedUnitIds).not.toContain('noted');
});

it('freezes only after a failed note load is retried successfully', async () => {
  let fail = true;
  const { result, rerender } = renderFilter(
    hostFor(async () => {
      if (fail) throw new Error('notes failed');
      return [unitNote];
    }),
  );
  rerender({ model: notedModel() });
  act(() =>
    result.current.filter.setCriteria({
      layers: null,
      query: '',
      speakers: null,
      certainty: null,
      notes: ['absent'],
    }),
  );
  await waitFor(() => expect(result.current.view.notesStatus).toBe('error'));
  expect(result.current.view.snapshot).toBeNull();
  expect(result.current.view.matchedUnitIds).toEqual([]);
  fail = false;
  await act(async () => {
    await result.current.filter.retryNotes();
  });
  await waitFor(() => expect(result.current.view.snapshot).toEqual(['plain']));
});

it('does not treat a noted segment as having no note while notes are loading', async () => {
  let release: (notes: ContentNote[]) => void = () => {};
  const pending = new Promise<ContentNote[]>((resolve) => {
    release = resolve;
  });
  const { result, rerender } = renderFilter(hostFor(() => pending));
  rerender({ model: notedModel() });
  act(() =>
    result.current.filter.setCriteria({
      layers: null,
      query: '',
      speakers: null,
      certainty: null,
      notes: ['absent'],
    }),
  );
  expect(result.current.view.applied).toBe(false);
  expect(result.current.view.matchedUnitIds).not.toContain('noted');
  release([unitNote]);
  await waitFor(() => expect(result.current.view.matchedUnitIds).toEqual(['plain']));
});

it('keeps a later match hidden and unwritable until refresh', async () => {
  const writes: string[] = [];
  const host = {
    desktopCall: async (_sessionId: string, method: string, raw: unknown) => {
      const input = (raw ?? {}) as Record<string, unknown>;
      if (method === 'notes.list') return [];
      if (method === 'units.previewViewEdit') {
        const unitId = (input.input as { unitId: string }).unitId;
        return { viewScope: input.scope, expectedAffectedUnitIds: [unitId], viewBasis: 'basis' };
      }
      if (method === 'units.setSkipProcessing') {
        const ids = (input.viewScope as { unitIds: string[] }).unitIds;
        const unitId = input.unitId as string;
        if (!ids.includes(unitId)) throw new Error('view excludes hidden unit');
        writes.push(unitId);
        return { id: unitId, skipProcessing: input.skip };
      }
      if (method === 'units.inspectEdit') return { status: 'not-submitted' };
      return [];
    },
  } as unknown as DesktopReadHost;
  const { result, rerender } = renderFilter(host);
  rerender({
    model: people([
      { id: 'a', speakerId: 'ada' },
      { id: 'b', speakerId: 'bo' },
    ]),
  });
  act(() => result.current.filter.toggle('ada'));
  expect(result.current.view.snapshot).toEqual(['a']);
  rerender({
    model: people([
      { id: 'a', speakerId: 'bo' },
      { id: 'b', speakerId: 'bo' },
    ]),
  });
  expect(result.current.view.snapshot).toEqual(['a']);
  expect(result.current.view.result?.staleUnitIds).toEqual(['a']);
  expect(result.current.view.model?.layers[0]?.units.map((unit) => unit.id)).toEqual(['a']);
  rerender({
    model: people([
      { id: 'a', speakerId: 'bo' },
      { id: 'b', speakerId: 'ada' },
    ]),
  });
  expect(result.current.view.snapshot).toEqual(['a']);
  expect(result.current.view.model?.layers[0]?.units.map((unit) => unit.id)).toEqual(['a']);
  const client = createDesktopClient(result.current.filter.host!);
  await client.setUnitSkipProcessing('s', { unitId: 'a', skip: true });
  await expect(client.setUnitSkipProcessing('s', { unitId: 'b', skip: true })).rejects.toThrow(
    /hidden/i,
  );
  expect(writes).toEqual(['a']);
  act(() => result.current.filter.refresh());
  expect(result.current.view.snapshot).toEqual(['b']);
  expect(result.current.view.model?.layers[0]?.units.map((unit) => unit.id)).toEqual(['b']);
});

it('does not refresh while leave protection declines', () => {
  const { result } = renderFilter();
  act(() => result.current.filter.toggle('ada'));
  const revision = result.current.view.revision;
  result.current.filter.leaveRef.current = () => {};
  act(() => result.current.filter.refresh());
  expect(result.current.view.revision).toBe(revision);
  expect(result.current.view.ids).toEqual(['ada']);
  result.current.filter.leaveRef.current = (go) => go();
  act(() => result.current.filter.refresh());
  expect(result.current.view.revision).toBeGreaterThan(revision);
  expect(result.current.view.ids).toEqual(['ada']);
});

it('keeps a frozen note snapshot when a later read fails', async () => {
  let fail = false;
  let notes: ContentNote[] = [unitNote];
  const { result, rerender } = renderFilter(
    hostFor(async () => {
      if (fail) throw new Error('notes failed');
      return notes;
    }),
  );
  rerender({ model: notedModel() });
  act(() =>
    result.current.filter.setCriteria({
      layers: null,
      query: '',
      speakers: null,
      certainty: null,
      notes: ['absent'],
    }),
  );
  await waitFor(() => expect(result.current.view.snapshot).toEqual(['plain']));
  fail = true;
  await act(async () => {
    await result.current.filter.retryNotes();
  });
  await waitFor(() => expect(result.current.view.notesStatus).toBe('error'));
  expect(result.current.view.snapshot).toEqual(['plain']);
  expect(result.current.view.applied).toBe(true);
  expect(result.current.view.model?.layers[0]?.units.map((unit) => unit.id)).toEqual(['plain']);
  notes = [];
  fail = false;
  await act(async () => {
    await result.current.filter.retryNotes();
  });
  await waitFor(() => expect(result.current.view.notesStatus).toBe('ready'));
  expect(result.current.view.snapshot).toEqual(['plain']);
  expect(result.current.view.model?.layers[0]?.units.map((unit) => unit.id)).toEqual(['plain']);
});
