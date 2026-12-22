import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import {
  prepareDesktopTextDocument,
  layoutDesktopTextDocument,
  fitDesktopTextDocument,
  type DesktopTextLayout,
} from './desktopTextDocumentLayout';
import type { LayerCardRef, LayerRowLayer } from './DesktopTranscriptionLayerRows';
import { measureTimelineTextWidthPx } from '../utils/timelineTextFlowLayout';
import { DesktopZoomControls } from './DesktopTranscriptionWorkspaceControls';
import { t, type Locale } from '../i18n';
import { useToast } from '../contexts/ToastContext';
import { shouldBypassTimelineWheel, resolveTimelineWheelPanDelta } from '../hooks/ui/useZoom';

export interface DesktopTextViewport extends DesktopTextLayout {
  scrollLeft: number;
  viewportWidth: number;
}
export function useDesktopTextLayout(input: {
  enabled: boolean;
  documentKey: string;
  locale: Locale;
  layers: readonly LayerRowLayer[];
  visibleIds: readonly string[];
  bodyRef: RefObject<HTMLDivElement | null>;
  selectedId: string | null;
  editing: LayerCardRef | null;
  draft: { unitId: string; text: string } | null;
  speakerNameOf?: ((id: string | null) => string) | undefined;
}) {
  const cache = useRef(new Map<string, number>()).current;
  const [fontRevision, setFontRevision] = useState(0);
  useEffect(() => {
    cache.clear();
    const loaded = () => {
      cache.clear();
      setFontRevision((value) => value + 1);
    };
    document.fonts?.addEventListener('loadingdone', loaded);
    return () => document.fonts?.removeEventListener('loadingdone', loaded);
  }, [input.documentKey, cache]);
  const [zoom, setZoom] = useState(100);
  const [viewport, setViewport] = useState({ width: 960, left: 0 });
  const toast = useToast();
  const measure = useCallback(
    (text: string, font?: string) => {
      const key = `${fontRevision}:${font}\n${text}`;
      const saved = cache.get(key);
      if (saved !== undefined) return saved;
      const width = measureTimelineTextWidthPx(text, font);
      if (cache.size >= 4096) cache.clear();
      cache.set(key, width);
      return width;
    },
    [cache, fontRevision],
  );
  const visibleKey = input.visibleIds.join('\n');
  const visible = useMemo(() => new Set(visibleKey.split('\n')), [visibleKey]);
  const namesKey = JSON.stringify(
    [
      ...new Set(
        input.layers.flatMap((layer) =>
          layer.units.map((unit) => unit.speakerId).filter((id): id is string => !!id),
        ),
      ),
    ].map((id) => [id, input.speakerNameOf?.(id) ?? '']),
  );
  const speakerNames = useMemo(() => new Map<string, string>(JSON.parse(namesKey)), [namesKey]);
  const prepared = useMemo(
    () =>
      input.enabled
        ? prepareDesktopTextDocument(
            input.layers,
            visible,
            measure,
            speakerNames,
            getComputedStyle(document.documentElement).getPropertyValue('--font-sans').trim() ||
              'sans-serif',
          )
        : null,
    [input.enabled, input.layers, visible, measure, speakerNames],
  );
  const layout = useMemo(
    () =>
      prepared
        ? layoutDesktopTextDocument(prepared, zoom, input.draft, input.editing, viewport.width)
        : null,
    [prepared, zoom, input.draft, input.editing, viewport.width],
  );
  const previous = useRef<{ layout: DesktopTextLayout; left: number } | null>(null);
  const selectedBefore = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!layout) {
      previous.current = null;
      return;
    }
    const root =
      input.bodyRef.current?.closest<HTMLElement>('.desktop-tx-workspace') ??
      document.querySelector<HTMLElement>('.desktop-tx-workspace');
    const body = [...(root?.querySelectorAll<HTMLElement>('.desktop-tx-lane__body') ?? [])].find(
      (el) => el.clientWidth > 0,
    );
    if (!body || !root) return;
    const bodies = () => [...root.querySelectorAll<HTMLElement>('.desktop-tx-lane__body')];
    let left = body.scrollLeft;
    const before = previous.current;
    const selected = [...layout.frames.keys()].find((key) => key.endsWith(`\n${input.selectedId}`));
    const anchor =
      selected ??
      (before &&
        [...before.layout.frames.keys()].find((key) => {
          const box = before.layout.frames.get(key)!;
          return box.left + box.width >= before.left;
        }));
    if (anchor && before) {
      const old = before.layout.frames.get(anchor),
        next = layout.frames.get(anchor);
      if (old && next) left = before.left + next.left - old.left;
    }
    if (selected && input.selectedId !== selectedBefore.current) {
      const frame = layout.frames.get(selected)!;
      if (frame.left < left || frame.left + frame.width > left + body.clientWidth)
        left = frame.left;
    }
    selectedBefore.current = input.selectedId;
    left = Math.max(0, Math.min(left, layout.contentWidthPx - body.clientWidth));
    for (const el of bodies()) el.scrollLeft = left;
    previous.current = { layout, left };
    setViewport((v) =>
      v.width === body.clientWidth && v.left === left ? v : { width: body.clientWidth, left },
    );
  }, [layout, input.bodyRef, input.selectedId]);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  useLayoutEffect(() => {
    if (!input.enabled || input.layers.length === 0) return;
    const root = input.bodyRef.current?.closest<HTMLElement>('.desktop-tx-workspace');
    if (!root) return;
    const bodies = () => [...root.querySelectorAll<HTMLElement>('.desktop-tx-lane__body')];
    const sync = (source: HTMLElement) => {
      const current = layoutRef.current;
      if (!current) return;
      const width = source.clientWidth;
      const left = Math.max(0, Math.min(source.scrollLeft, current.contentWidthPx - width));
      for (const el of bodies()) if (el.scrollLeft !== left) el.scrollLeft = left;
      previous.current = { layout: current, left };
      setViewport((v) => (v.width === width && v.left === left ? v : { width, left }));
    };
    const onScroll = (event: Event) => {
      if (
        event.target instanceof HTMLElement &&
        event.target.matches('.desktop-tx-lane__body') &&
        event.target.clientWidth > 0
      )
        sync(event.target);
    };
    const wheel = (event: WheelEvent) => {
      if (!(event.target instanceof Element)) return;
      if (event.ctrlKey || event.metaKey) {
        if (!event.deltaY) return;
        event.preventDefault();
        setZoom((value) =>
          Math.max(25, Math.min(200, value * (event.deltaY > 0 ? 1 / 1.15 : 1.15))),
        );
        return;
      }
      if (shouldBypassTimelineWheel(event.target, root, event)) return;
      const body = bodies().find((el) => el.clientWidth > 0);
      const delta = resolveTimelineWheelPanDelta(event);
      if (body && delta && (layoutRef.current?.contentWidthPx ?? 0) > body.clientWidth) {
        event.preventDefault();
        body.scrollLeft += delta;
        sync(body);
      }
    };
    const resize = () => {
      const body = bodies().find((el) => el.clientWidth > 0);
      if (body) sync(body);
    };
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
    observer?.observe(root);
    root.addEventListener('scroll', onScroll, true);
    root.addEventListener('wheel', wheel, { passive: false });
    return () => {
      observer?.disconnect();
      root.removeEventListener('scroll', onScroll, true);
      root.removeEventListener('wheel', wheel);
    };
  }, [input.enabled, input.bodyRef, input.documentKey, input.layers.length]);
  const fit = (selectedId?: string) => {
    if (!prepared) return;
    const { percent, compact } = fitDesktopTextDocument(prepared, viewport.width, selectedId);
    setZoom(percent);
    if (selectedId) {
      const frame = [...(layout?.frames ?? [])].find(([key]) =>
        key.endsWith(`\n${selectedId}`),
      )?.[1];
      const root = input.bodyRef.current?.closest('.desktop-tx-workspace');
      if (frame && root && layout) {
        // Re-anchor the next layout now. The native scroll event runs after the zoom commit.
        previous.current = { layout, left: frame.left };
        for (const body of root.querySelectorAll<HTMLElement>('.desktop-tx-lane__body'))
          body.scrollLeft = frame.left;
      }
    }
    if (compact)
      toast.showToast(t(input.locale, 'app.desktopTranscription.textFitCompact'), 'info');
  };
  return {
    layout: layout
      ? {
          ...layout,
          scrollLeft: viewport.left,
          viewportWidth: viewport.width,
        }
      : undefined,
    toolbar:
      layout && layout.frames.size ? (
        <div className="desktop-tx-text-zoom">
          <DesktopZoomControls
            locale={input.locale}
            zoomPercent={zoom}
            minZoomPercent={25}
            maxZoomPercent={200}
            canFitSelection={!!input.selectedId}
            onFitAll={() => fit()}
            onFitSelection={() => {
              if (input.selectedId) fit(input.selectedId);
            }}
            onZoomPercent={setZoom}
          />
        </div>
      ) : null,
  };
}

export function useDesktopLaneTextLayout(
  props: {
    hasAudio: boolean;
    lanes?: { nameOf: (id: string | null) => string } | undefined;
    sessionId: string | null;
    manuscriptId: string | null;
    locale: Locale;
    layers?: readonly LayerRowLayer[] | undefined;
    tierRef: RefObject<HTMLDivElement | null>;
    selectedUnitId: string | null;
    bodyDraft: { unitId: string; text: string } | null;
  },
  tree: readonly { layerId: string; folded: boolean }[],
  editing: LayerCardRef | null,
  enabled: boolean,
) {
  return useDesktopTextLayout({
    enabled: !props.hasAudio && enabled,
    documentKey: `${props.sessionId}/${props.manuscriptId}`,
    locale: props.locale,
    layers: props.layers ?? [],
    visibleIds: tree.filter((row) => !row.folded).map((row) => row.layerId),
    bodyRef: props.tierRef,
    selectedId: props.selectedUnitId,
    editing,
    draft: props.bodyDraft,
    speakerNameOf: props.lanes?.nameOf,
  });
}
