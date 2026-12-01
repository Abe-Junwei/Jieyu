// @vitest-environment jsdom
import type React from 'react';
import { fireEvent, render, screen, renderHook, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LayerDocType, LayerUnitDocType } from '../../db';
import type { TimelineUnitView } from './timelineUnitView';
import { useTimelineAnnotationHelpers } from './useTimelineAnnotationHelpers';

function makeSegmentUnit(
  id: string,
  layerId: string,
  startTime: number,
  endTime: number,
  parentUnitId?: string,
): TimelineUnitView {
  return {
    id,
    kind: 'segment',
    mediaId: 'media-1',
    layerId,
    startTime,
    endTime,
    text: '',
    ...(parentUnitId ? { parentUnitId } : {}),
  };
}

function makeUnitUnit(
  id: string,
  layerId: string,
  startTime: number,
  endTime: number,
): TimelineUnitView {
  return {
    id,
    kind: 'unit',
    mediaId: 'media-1',
    layerId,
    startTime,
    endTime,
    text: '',
  };
}

function makeUnitDoc(id: string, startTime: number, endTime: number): LayerUnitDocType {
  const now = new Date().toISOString();
  return {
    id,
    textId: 'text-1',
    mediaId: 'media-1',
    startTime,
    endTime,
    createdAt: now,
    updatedAt: now,
  };
}

const TIMELINE_TEXT_LAYERS_FOR_TESTS = [
  'layer-seg',
  'layer-dependent',
  'layer-input',
  'layer-display',
  'layer-source',
  'layer-label',
  'layer-tibetan',
].map((id) => ({ id, layerType: 'transcription' as const }));

function makeLayer(id: string): LayerDocType {
  const now = new Date().toISOString();
  return {
    id,
    textId: 'text-1',
    key: `layer_${id}`,
    name: { zho: id },
    layerType: 'transcription',
    languageId: 'cmn',
    modality: 'text',
    acceptsAudio: false,
    sortOrder: 0,
    createdAt: now,
    updatedAt: now,
  } as LayerDocType;
}

afterEach(() => {
  cleanup();
});

describe('useTimelineAnnotationHelpers', () => {
  it('preserves existing multi-selection when context-clicking a selected segment', () => {
    const selectTimelineUnit = vi.fn();
    const selectSegment = vi.fn();
    const selectUnit = vi.fn();
    const setSelectedLayerId = vi.fn();
    const onFocusLayerRow = vi.fn();
    const setCtxMenu = vi.fn();

    const { result } = renderHook(() =>
      useTimelineAnnotationHelpers({
        manualSelectTsRef: { current: 0 },
        player: {
          isPlaying: false,
          stop: vi.fn(),
          seekTo: vi.fn(),
        },
        selectedTimelineUnit: { layerId: 'layer-seg', unitId: 'seg-1', kind: 'segment' },
        selectUnitRange: vi.fn(),
        toggleUnitSelection: vi.fn(),
        selectTimelineUnit,
        selectUnit,
        selectSegment,
        setSelectedLayerId,
        onFocusLayerRow,
        tierContainerRef: { current: null },
        zoomPxPerSec: 100,
        setCtxMenu,
        timelineTextLayers: TIMELINE_TEXT_LAYERS_FOR_TESTS,
        navigateUnitFromInput: vi.fn(),
        waveformAreaRef: { current: null },
        dragPreview: null,
        selectedUnitIds: new Set(['seg-1', 'seg-2']),
        focusedLayerRowId: 'layer-seg',
        zoomToUnit: vi.fn(),
        startTimelineResizeDrag: vi.fn(),
        handleNoteClick: vi.fn(),
        resolveNoteIndicatorTarget: vi.fn(() => null),
        independentLayerIds: new Set(['layer-seg']),
      }),
    );

    render(
      result.current.renderAnnotationItem(
        makeSegmentUnit('seg-2', 'layer-seg', 1, 2),
        makeLayer('layer-seg'),
        'segment-2',
        {
          onChange: vi.fn(),
          onBlur: vi.fn(),
        },
      ),
    );

    fireEvent.contextMenu(screen.getByText('segment-2'));

    expect(selectTimelineUnit).not.toHaveBeenCalled();
    expect(selectSegment).not.toHaveBeenCalled();
    expect(selectUnit).not.toHaveBeenCalled();
    expect(setSelectedLayerId).toHaveBeenCalledWith('layer-seg');
    expect(onFocusLayerRow).toHaveBeenCalledWith('layer-seg');
    expect(setCtxMenu).toHaveBeenCalledWith({
      x: 0,
      y: 0,
      unitId: 'seg-2',
      layerId: 'layer-seg',
      unitKind: 'segment',
      splitTime: 1.001,
      source: 'timeline',
      menuSurface: 'timeline-annotation',
      layerType: 'transcription',
    });
  });

  it('routes lane click selection through applyTimelineSelectionCommand when funnel is wired', () => {
    const applyTimelineSelectionCommand = vi.fn();
    const selectTimelineUnit = vi.fn();

    const { result } = renderHook(() =>
      useTimelineAnnotationHelpers({
        manualSelectTsRef: { current: 0 },
        player: {
          isPlaying: false,
          stop: vi.fn(),
          seekTo: vi.fn(),
        },
        selectedTimelineUnit: null,
        selectUnitRange: vi.fn(),
        toggleUnitSelection: vi.fn(),
        selectTimelineUnit,
        applyTimelineSelectionCommand,
        selectUnit: vi.fn(),
        selectSegment: vi.fn(),
        setSelectedLayerId: vi.fn(),
        onFocusLayerRow: vi.fn(),
        tierContainerRef: { current: null },
        zoomPxPerSec: 100,
        setCtxMenu: vi.fn(),
        timelineTextLayers: TIMELINE_TEXT_LAYERS_FOR_TESTS,
        navigateUnitFromInput: vi.fn(),
        waveformAreaRef: { current: null },
        dragPreview: null,
        selectedUnitIds: new Set<string>(),
        focusedLayerRowId: 'layer-input',
        zoomToUnit: vi.fn(),
        startTimelineResizeDrag: vi.fn(),
        handleNoteClick: vi.fn(),
        resolveNoteIndicatorTarget: vi.fn(() => null),
        independentLayerIds: new Set<string>(),
      }),
    );

    result.current.handleAnnotationClick('unit-1', 0.5, 'layer-input', {
      shiftKey: false,
      metaKey: false,
      ctrlKey: false,
    } as unknown as React.MouseEvent);

    expect(applyTimelineSelectionCommand).toHaveBeenCalledWith({
      type: 'selectTimelineUnit',
      unit: { layerId: 'layer-input', unitId: 'unit-1', kind: 'unit' },
    });
    expect(selectTimelineUnit).not.toHaveBeenCalled();
  });

  it('routes dependent segment-backed lane context menu with segment unit kind', () => {
    const setCtxMenu = vi.fn();

    const { result } = renderHook(() =>
      useTimelineAnnotationHelpers({
        manualSelectTsRef: { current: 0 },
        player: {
          isPlaying: false,
          stop: vi.fn(),
          seekTo: vi.fn(),
        },
        selectedTimelineUnit: { layerId: 'layer-dependent', unitId: 'seg-1', kind: 'segment' },
        selectUnitRange: vi.fn(),
        toggleUnitSelection: vi.fn(),
        selectTimelineUnit: vi.fn(),
        selectUnit: vi.fn(),
        selectSegment: vi.fn(),
        setSelectedLayerId: vi.fn(),
        onFocusLayerRow: vi.fn(),
        tierContainerRef: { current: null },
        zoomPxPerSec: 100,
        setCtxMenu,
        timelineTextLayers: TIMELINE_TEXT_LAYERS_FOR_TESTS,
        navigateUnitFromInput: vi.fn(),
        waveformAreaRef: { current: null },
        dragPreview: null,
        selectedUnitIds: new Set(['seg-1']),
        focusedLayerRowId: 'layer-dependent',
        zoomToUnit: vi.fn(),
        startTimelineResizeDrag: vi.fn(),
        handleNoteClick: vi.fn(),
        resolveNoteIndicatorTarget: vi.fn(() => null),
        independentLayerIds: new Set(['layer-dependent']),
      }),
    );

    render(
      result.current.renderAnnotationItem(
        makeSegmentUnit('seg-1', 'layer-dependent', 1, 2),
        makeLayer('layer-dependent'),
        'segment-dependent',
        {
          onChange: vi.fn(),
          onBlur: vi.fn(),
        },
      ),
    );

    fireEvent.contextMenu(screen.getByTitle('00:01.0 – 00:02.0'));

    expect(setCtxMenu).toHaveBeenCalledWith(
      expect.objectContaining({
        unitId: 'seg-1',
        layerId: 'layer-dependent',
        unitKind: 'segment',
        menuSurface: 'timeline-annotation',
        layerType: 'transcription',
        source: 'timeline',
      }),
    );
  });

  it('preserves native editing on the active input and opens the segment menu on its card', () => {
    const setCtxMenu = vi.fn();

    const { result } = renderHook(() =>
      useTimelineAnnotationHelpers({
        manualSelectTsRef: { current: 0 },
        player: {
          isPlaying: false,
          stop: vi.fn(),
          seekTo: vi.fn(),
        },
        selectedTimelineUnit: { layerId: 'layer-input', unitId: 'utt-1', kind: 'unit' },
        selectUnitRange: vi.fn(),
        toggleUnitSelection: vi.fn(),
        selectTimelineUnit: vi.fn(),
        selectUnit: vi.fn(),
        selectSegment: vi.fn(),
        setSelectedLayerId: vi.fn(),
        onFocusLayerRow: vi.fn(),
        tierContainerRef: { current: null },
        zoomPxPerSec: 100,
        setCtxMenu,
        timelineTextLayers: TIMELINE_TEXT_LAYERS_FOR_TESTS,
        navigateUnitFromInput: vi.fn(),
        waveformAreaRef: { current: null },
        dragPreview: null,
        selectedUnitIds: new Set(['utt-1']),
        focusedLayerRowId: 'layer-input',
        zoomToUnit: vi.fn(),
        startTimelineResizeDrag: vi.fn(),
        handleNoteClick: vi.fn(),
        resolveNoteIndicatorTarget: vi.fn(() => null),
        independentLayerIds: new Set(),
      }),
    );

    render(
      result.current.renderAnnotationItem(
        makeUnitUnit('utt-1', 'layer-input', 1, 2),
        makeLayer('layer-input'),
        'draft text',
        {
          onChange: vi.fn(),
          onBlur: vi.fn(),
        },
      ),
    );

    const input = screen.getByRole('textbox');
    expect(fireEvent.contextMenu(input)).toBe(true);
    expect(setCtxMenu).not.toHaveBeenCalled();

    fireEvent.contextMenu(input.closest('.timeline-annotation')!);
    expect(setCtxMenu).toHaveBeenCalledWith(
      expect.objectContaining({
        unitId: 'utt-1',
        layerId: 'layer-input',
        unitKind: 'unit',
        splitTime: 1.001,
        x: 0,
        y: 0,
        menuSurface: 'timeline-annotation',
        layerType: 'transcription',
        source: 'timeline',
      }),
    );
  });

  it('marks focused-layer current segment with theme highlight class', () => {
    const { result } = renderHook(() =>
      useTimelineAnnotationHelpers({
        manualSelectTsRef: { current: 0 },
        player: {
          isPlaying: false,
          stop: vi.fn(),
          seekTo: vi.fn(),
        },
        selectedTimelineUnit: { layerId: 'layer-source', unitId: 'seg-1', kind: 'segment' },
        selectUnitRange: vi.fn(),
        toggleUnitSelection: vi.fn(),
        selectTimelineUnit: vi.fn(),
        selectUnit: vi.fn(),
        selectSegment: vi.fn(),
        setSelectedLayerId: vi.fn(),
        onFocusLayerRow: vi.fn(),
        tierContainerRef: { current: null },
        zoomPxPerSec: 100,
        setCtxMenu: vi.fn(),
        timelineTextLayers: TIMELINE_TEXT_LAYERS_FOR_TESTS,
        navigateUnitFromInput: vi.fn(),
        waveformAreaRef: { current: null },
        dragPreview: null,
        selectedUnitIds: new Set(),
        focusedLayerRowId: 'layer-display',
        zoomToUnit: vi.fn(),
        startTimelineResizeDrag: vi.fn(),
        handleNoteClick: vi.fn(),
        resolveNoteIndicatorTarget: vi.fn(() => null),
        independentLayerIds: new Set(['layer-display']),
      }),
    );

    const { container } = render(
      result.current.renderAnnotationItem(
        makeSegmentUnit('seg-1', 'layer-display', 1, 2),
        makeLayer('layer-display'),
        'segment text',
        {
          onChange: vi.fn(),
          onBlur: vi.fn(),
        },
      ),
    );

    expect(container.querySelector('.timeline-annotation-layer-current')).toBeTruthy();
  });

  it('uses currentTimelineUnitId fallback for focused-layer current highlight', () => {
    const { result } = renderHook(() =>
      useTimelineAnnotationHelpers({
        manualSelectTsRef: { current: 0 },
        player: {
          isPlaying: false,
          stop: vi.fn(),
          seekTo: vi.fn(),
        },
        selectedTimelineUnit: null,
        currentTimelineUnitId: 'seg-fallback',
        selectUnitRange: vi.fn(),
        toggleUnitSelection: vi.fn(),
        selectTimelineUnit: vi.fn(),
        selectUnit: vi.fn(),
        selectSegment: vi.fn(),
        setSelectedLayerId: vi.fn(),
        onFocusLayerRow: vi.fn(),
        tierContainerRef: { current: null },
        zoomPxPerSec: 100,
        setCtxMenu: vi.fn(),
        timelineTextLayers: TIMELINE_TEXT_LAYERS_FOR_TESTS,
        navigateUnitFromInput: vi.fn(),
        waveformAreaRef: { current: null },
        dragPreview: null,
        selectedUnitIds: new Set(),
        focusedLayerRowId: 'layer-display',
        zoomToUnit: vi.fn(),
        startTimelineResizeDrag: vi.fn(),
        handleNoteClick: vi.fn(),
        resolveNoteIndicatorTarget: vi.fn(() => null),
        independentLayerIds: new Set(['layer-display']),
      }),
    );

    const { container } = render(
      result.current.renderAnnotationItem(
        makeSegmentUnit('seg-fallback', 'layer-display', 1, 2),
        makeLayer('layer-display'),
        'segment text',
        {
          onChange: vi.fn(),
          onBlur: vi.fn(),
        },
      ),
    );

    expect(container.querySelector('.timeline-annotation-layer-current')).toBeTruthy();
  });

  it('renders self-certainty badge on segment row from host unit', () => {
    const host: LayerUnitDocType = {
      ...makeUnitDoc('utt-host', 1, 2),
      selfCertainty: 'certain',
    };
    const seg = makeSegmentUnit('seg-bound', 'layer-seg', 1, 2, 'utt-host');

    const { result } = renderHook(() =>
      useTimelineAnnotationHelpers({
        manualSelectTsRef: { current: 0 },
        player: {
          isPlaying: false,
          stop: vi.fn(),
          seekTo: vi.fn(),
        },
        selectedTimelineUnit: null,
        selectUnitRange: vi.fn(),
        toggleUnitSelection: vi.fn(),
        selectTimelineUnit: vi.fn(),
        selectUnit: vi.fn(),
        selectSegment: vi.fn(),
        setSelectedLayerId: vi.fn(),
        onFocusLayerRow: vi.fn(),
        tierContainerRef: { current: null },
        zoomPxPerSec: 100,
        setCtxMenu: vi.fn(),
        timelineTextLayers: TIMELINE_TEXT_LAYERS_FOR_TESTS,
        navigateUnitFromInput: vi.fn(),
        waveformAreaRef: { current: null },
        dragPreview: null,
        selectedUnitIds: new Set(),
        focusedLayerRowId: 'layer-seg',
        zoomToUnit: vi.fn(),
        startTimelineResizeDrag: vi.fn(),
        handleNoteClick: vi.fn(),
        resolveNoteIndicatorTarget: vi.fn(() => null),
        independentLayerIds: new Set(['layer-seg']),
        resolveSelfCertaintyForUnit: () => host.selfCertainty,
      }),
    );

    const { container } = render(
      result.current.renderAnnotationItem(seg, makeLayer('layer-seg'), 'segment text', {
        onChange: vi.fn(),
        onBlur: vi.fn(),
      }),
    );

    expect(container.querySelector('.timeline-annotation-self-certainty--certain')).toBeTruthy();
  });

  it('renders self-certainty badge for independent segment rows when the segment id itself is the host unit id', () => {
    const host: LayerUnitDocType = {
      ...makeUnitDoc('seg-self-host', 1, 2),
      selfCertainty: 'uncertain',
    };
    const seg = makeSegmentUnit('seg-self-host', 'layer-seg', 1, 2);

    const { result } = renderHook(() =>
      useTimelineAnnotationHelpers({
        manualSelectTsRef: { current: 0 },
        player: {
          isPlaying: false,
          stop: vi.fn(),
          seekTo: vi.fn(),
        },
        selectedTimelineUnit: null,
        selectUnitRange: vi.fn(),
        toggleUnitSelection: vi.fn(),
        selectTimelineUnit: vi.fn(),
        selectUnit: vi.fn(),
        selectSegment: vi.fn(),
        setSelectedLayerId: vi.fn(),
        onFocusLayerRow: vi.fn(),
        tierContainerRef: { current: null },
        zoomPxPerSec: 100,
        setCtxMenu: vi.fn(),
        timelineTextLayers: TIMELINE_TEXT_LAYERS_FOR_TESTS,
        navigateUnitFromInput: vi.fn(),
        waveformAreaRef: { current: null },
        dragPreview: null,
        selectedUnitIds: new Set(),
        focusedLayerRowId: 'layer-seg',
        zoomToUnit: vi.fn(),
        startTimelineResizeDrag: vi.fn(),
        handleNoteClick: vi.fn(),
        resolveNoteIndicatorTarget: vi.fn(() => null),
        independentLayerIds: new Set(['layer-seg']),
        resolveSelfCertaintyForUnit: () => host.selfCertainty,
      }),
    );

    const { container } = render(
      result.current.renderAnnotationItem(seg, makeLayer('layer-seg'), 'segment text', {
        onChange: vi.fn(),
        onBlur: vi.fn(),
      }),
    );

    expect(container.querySelector('.timeline-annotation-self-certainty--uncertain')).toBeTruthy();
  });
  it('renders self-certainty badge for a contained segment even without explicit parentUnitId', () => {
    const host: LayerUnitDocType = {
      ...makeUnitDoc('utt-contained', 1, 2),
      selfCertainty: 'uncertain',
    };
    const seg = makeSegmentUnit('seg-loose', 'layer-seg', 1.2, 1.8);

    const { result } = renderHook(() =>
      useTimelineAnnotationHelpers({
        manualSelectTsRef: { current: 0 },
        player: {
          isPlaying: false,
          stop: vi.fn(),
          seekTo: vi.fn(),
        },
        selectedTimelineUnit: null,
        selectUnitRange: vi.fn(),
        toggleUnitSelection: vi.fn(),
        selectTimelineUnit: vi.fn(),
        selectUnit: vi.fn(),
        selectSegment: vi.fn(),
        setSelectedLayerId: vi.fn(),
        onFocusLayerRow: vi.fn(),
        tierContainerRef: { current: null },
        zoomPxPerSec: 100,
        setCtxMenu: vi.fn(),
        timelineTextLayers: TIMELINE_TEXT_LAYERS_FOR_TESTS,
        navigateUnitFromInput: vi.fn(),
        waveformAreaRef: { current: null },
        dragPreview: null,
        selectedUnitIds: new Set(),
        focusedLayerRowId: 'layer-seg',
        zoomToUnit: vi.fn(),
        startTimelineResizeDrag: vi.fn(),
        handleNoteClick: vi.fn(),
        resolveNoteIndicatorTarget: vi.fn(() => null),
        independentLayerIds: new Set(['layer-seg']),
        resolveSelfCertaintyForUnit: () => host.selfCertainty,
      }),
    );

    const { container } = render(
      result.current.renderAnnotationItem(seg, makeLayer('layer-seg'), 'segment text', {
        onChange: vi.fn(),
        onBlur: vi.fn(),
      }),
    );

    expect(container.querySelector('.timeline-annotation-self-certainty--uncertain')).toBeTruthy();
  });

  it('renders self-certainty badge for timeline unit view segments via parentUnitId', () => {
    const host: LayerUnitDocType = {
      ...makeUnitDoc('utt-timeline-parent', 1, 2),
      selfCertainty: 'certain',
    };
    const timelineViewLike: TimelineUnitView = {
      id: 'seg-view-1',
      kind: 'segment',
      mediaId: 'media-1',
      layerId: 'layer-seg',
      startTime: 8,
      endTime: 9,
      text: '',
      parentUnitId: 'utt-timeline-parent',
    };

    const { result } = renderHook(() =>
      useTimelineAnnotationHelpers({
        manualSelectTsRef: { current: 0 },
        player: {
          isPlaying: false,
          stop: vi.fn(),
          seekTo: vi.fn(),
        },
        selectedTimelineUnit: null,
        selectUnitRange: vi.fn(),
        toggleUnitSelection: vi.fn(),
        selectTimelineUnit: vi.fn(),
        selectUnit: vi.fn(),
        selectSegment: vi.fn(),
        setSelectedLayerId: vi.fn(),
        onFocusLayerRow: vi.fn(),
        tierContainerRef: { current: null },
        zoomPxPerSec: 100,
        setCtxMenu: vi.fn(),
        timelineTextLayers: TIMELINE_TEXT_LAYERS_FOR_TESTS,
        navigateUnitFromInput: vi.fn(),
        waveformAreaRef: { current: null },
        dragPreview: null,
        selectedUnitIds: new Set(),
        focusedLayerRowId: 'layer-seg',
        zoomToUnit: vi.fn(),
        startTimelineResizeDrag: vi.fn(),
        handleNoteClick: vi.fn(),
        resolveNoteIndicatorTarget: vi.fn(() => null),
        independentLayerIds: new Set(['layer-seg']),
        resolveSelfCertaintyForUnit: () => host.selfCertainty,
      }),
    );

    const { container } = render(
      result.current.renderAnnotationItem(
        timelineViewLike,
        makeLayer('layer-seg'),
        'segment text',
        {
          onChange: vi.fn(),
          onBlur: vi.fn(),
        },
      ),
    );

    expect(container.querySelector('.timeline-annotation-self-certainty--certain')).toBeTruthy();
  });

  it('keeps certainty isolated to the display lane when a dependent row reuses a source segment', () => {
    const seg = makeSegmentUnit('seg-source', 'layer-source', 3, 4, 'utt-host');

    const { result } = renderHook(() =>
      useTimelineAnnotationHelpers({
        manualSelectTsRef: { current: 0 },
        player: {
          isPlaying: false,
          stop: vi.fn(),
          seekTo: vi.fn(),
        },
        selectedTimelineUnit: null,
        selectUnitRange: vi.fn(),
        toggleUnitSelection: vi.fn(),
        selectTimelineUnit: vi.fn(),
        selectUnit: vi.fn(),
        selectSegment: vi.fn(),
        setSelectedLayerId: vi.fn(),
        onFocusLayerRow: vi.fn(),
        tierContainerRef: { current: null },
        zoomPxPerSec: 100,
        setCtxMenu: vi.fn(),
        timelineTextLayers: TIMELINE_TEXT_LAYERS_FOR_TESTS,
        navigateUnitFromInput: vi.fn(),
        waveformAreaRef: { current: null },
        dragPreview: null,
        selectedUnitIds: new Set(),
        focusedLayerRowId: 'layer-display',
        zoomToUnit: vi.fn(),
        startTimelineResizeDrag: vi.fn(),
        handleNoteClick: vi.fn(),
        resolveNoteIndicatorTarget: vi.fn(() => null),
        independentLayerIds: new Set(['layer-source']),
        resolveSelfCertaintyForUnit: (_unitId, layerId) =>
          layerId === 'layer-source' ? 'certain' : undefined,
      }),
    );

    const { container } = render(
      result.current.renderAnnotationItem(seg, makeLayer('layer-display'), 'segment text', {
        onChange: vi.fn(),
        onBlur: vi.fn(),
      }),
    );

    expect(container.querySelector('.timeline-annotation-self-certainty--certain')).toBeFalsy();
  });

  it('does not surface a source-layer ambiguity marker inside a different display lane', () => {
    const seg = makeSegmentUnit('seg-ambiguous', 'layer-source', 3, 4, 'utt-host');

    const { result } = renderHook(() =>
      useTimelineAnnotationHelpers({
        manualSelectTsRef: { current: 0 },
        player: {
          isPlaying: false,
          stop: vi.fn(),
          seekTo: vi.fn(),
        },
        selectedTimelineUnit: null,
        selectUnitRange: vi.fn(),
        toggleUnitSelection: vi.fn(),
        selectTimelineUnit: vi.fn(),
        selectUnit: vi.fn(),
        selectSegment: vi.fn(),
        setSelectedLayerId: vi.fn(),
        onFocusLayerRow: vi.fn(),
        tierContainerRef: { current: null },
        zoomPxPerSec: 100,
        setCtxMenu: vi.fn(),
        timelineTextLayers: TIMELINE_TEXT_LAYERS_FOR_TESTS,
        navigateUnitFromInput: vi.fn(),
        waveformAreaRef: { current: null },
        dragPreview: null,
        selectedUnitIds: new Set(),
        focusedLayerRowId: 'layer-display',
        zoomToUnit: vi.fn(),
        startTimelineResizeDrag: vi.fn(),
        handleNoteClick: vi.fn(),
        resolveNoteIndicatorTarget: vi.fn(() => null),
        independentLayerIds: new Set(['layer-source']),
        resolveSelfCertaintyForUnit: () => undefined,
        resolveSelfCertaintyAmbiguityForUnit: (_unitId, layerId) => layerId === 'layer-source',
      }),
    );

    const { container } = render(
      result.current.renderAnnotationItem(seg, makeLayer('layer-display'), 'segment text', {
        onChange: vi.fn(),
        onBlur: vi.fn(),
      }),
    );

    expect(container.querySelector('.timeline-annotation-self-certainty-ambiguous')).toBeFalsy();
    expect(container.querySelector('.timeline-annotation-self-certainty--certain')).toBeFalsy();
  });

  it('omits the middle blank row when a lane has no variety or alias line', () => {
    const layer = {
      ...makeLayer('layer-label'),
      languageId: 'eng',
      orthographyId: 'eng-latn',
      name: { zho: '转写层' },
    } as LayerDocType;

    const { result } = renderHook(() =>
      useTimelineAnnotationHelpers({
        manualSelectTsRef: { current: 0 },
        player: {
          isPlaying: false,
          stop: vi.fn(),
          seekTo: vi.fn(),
        },
        selectedTimelineUnit: null,
        selectUnitRange: vi.fn(),
        toggleUnitSelection: vi.fn(),
        selectTimelineUnit: vi.fn(),
        selectUnit: vi.fn(),
        selectSegment: vi.fn(),
        setSelectedLayerId: vi.fn(),
        onFocusLayerRow: vi.fn(),
        tierContainerRef: { current: null },
        zoomPxPerSec: 100,
        setCtxMenu: vi.fn(),
        timelineTextLayers: TIMELINE_TEXT_LAYERS_FOR_TESTS,
        navigateUnitFromInput: vi.fn(),
        waveformAreaRef: { current: null },
        dragPreview: null,
        selectedUnitIds: new Set(),
        focusedLayerRowId: 'layer-label',
        zoomToUnit: vi.fn(),
        startTimelineResizeDrag: vi.fn(),
        handleNoteClick: vi.fn(),
        resolveNoteIndicatorTarget: vi.fn(() => null),
        independentLayerIds: new Set(['layer-label']),
        orthographies: [
          {
            id: 'eng-latn',
            languageId: 'eng',
            name: { 'zh-CN': '英语标准拼写' },
          } as any,
        ],
      }),
    );

    const { container } = render(<div>{result.current.renderLaneLabel(layer)}</div>);

    expect(container.querySelectorAll('br')).toHaveLength(1);
    expect(container.textContent).toMatch(/(?:英语|English) eng/);
    expect(container.textContent).toContain('英语标准拼写');
  });

  it('renders the localized Tibetan name for legacy tib codes in lane headers', () => {
    const layer = {
      ...makeLayer('layer-tibetan'),
      languageId: 'tib',
      name: { zho: '藏语转写层' },
    } as LayerDocType;

    const { result } = renderHook(() =>
      useTimelineAnnotationHelpers({
        manualSelectTsRef: { current: 0 },
        player: {
          isPlaying: false,
          stop: vi.fn(),
          seekTo: vi.fn(),
        },
        selectedTimelineUnit: null,
        selectUnitRange: vi.fn(),
        toggleUnitSelection: vi.fn(),
        selectTimelineUnit: vi.fn(),
        selectUnit: vi.fn(),
        selectSegment: vi.fn(),
        setSelectedLayerId: vi.fn(),
        onFocusLayerRow: vi.fn(),
        tierContainerRef: { current: null },
        zoomPxPerSec: 100,
        setCtxMenu: vi.fn(),
        timelineTextLayers: TIMELINE_TEXT_LAYERS_FOR_TESTS,
        navigateUnitFromInput: vi.fn(),
        waveformAreaRef: { current: null },
        dragPreview: null,
        selectedUnitIds: new Set(),
        focusedLayerRowId: 'layer-tibetan',
        zoomToUnit: vi.fn(),
        startTimelineResizeDrag: vi.fn(),
        handleNoteClick: vi.fn(),
        resolveNoteIndicatorTarget: vi.fn(() => null),
        independentLayerIds: new Set(['layer-tibetan']),
        orthographies: [],
      }),
    );

    const { container } = render(<div>{result.current.renderLaneLabel(layer)}</div>);

    expect(container.textContent).toContain('藏语');
    expect(container.textContent).not.toContain('tib藏语转写层');
  });
});
