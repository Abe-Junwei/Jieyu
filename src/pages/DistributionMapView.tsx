import { IconTipTrigger } from '../components/ui/IconTip';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { featureFlags } from '../ai/config/featureFlags';
import { useEffect, useRef, useState } from 'react';
import { PanelButton } from '../components/ui/PanelButton';
import { useLocale, t } from '../i18n';
import type { Map as MapView } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

import type { MapProps } from './DesktopPlaceMap';
import type { PickPoint } from './usePlaceTools';
const scheme = 'jieyu-distribution';
export function OnlineMap({
  host,
  sessionId,
  languageId,
  places,
  draft,
  selected,
  select,
  change,
  fail,
  connectionKey,
  pick,
}: MapProps & {
  fail: () => void;
  connectionKey: string;
  pick?: ((point: PickPoint) => void) | undefined;
}) {
  const locale = useLocale();
  const root = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<{ map: MapView; gl: typeof import('maplibre-gl') } | null>(null);
  const [overview, showAll] = useState(0);
  const fitted = useRef<{ map: MapView; overview: number } | null>(null);
  const sourceKey = useRef(connectionKey);
  const latest = useRef({ draft, select, change, fail, pick });
  useEffect(() => {
    latest.current = { draft, select, change, fail, pick };
  });
  useEffect(() => {
    let active = true;
    let cleanup: (() => void) | undefined;
    void import('maplibre-gl')
      .then((gl) => {
        if (!active || !root.current) return;
        if (!host.mapTile) throw Error('offline');
        gl.setWorkerUrl(workerUrl);
        gl.addProtocol(scheme, async ({ url }, controller) => {
          const [key, ...path] = url.slice(scheme.length + 3).split('/');
          const bytes = await host.mapTile!(sessionId, languageId, path.join('/'), key!);
          controller.signal.throwIfAborted();
          return { data: await createImageBitmap(new Blob([bytes])) };
        });
        cleanup = () => gl.removeProtocol(scheme);
        const map = new gl.Map({
          container: root.current,
          renderWorldCopies: false,
          maxZoom: 19,
          attributionControl: false,
          style: {
            version: 8,
            sources: {
              osm: {
                type: 'raster',
                tiles: [scheme + '://' + sourceKey.current + '/{z}/{x}/{y}'],
                tileSize: 256,
                maxzoom: 19,
              },
            },
            layers: [
              { id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-saturation': -0.78 } },
            ],
          },
        });
        const observer = new ResizeObserver(() => map.resize());
        observer.observe(root.current);
        cleanup = () => {
          observer.disconnect();
          map.remove();
          gl.removeProtocol(scheme);
        };
        map.addControl(new gl.NavigationControl({ showCompass: false }), 'top-right');
        map.on('idle', () => {
          if (active && root.current) root.current.dataset.loaded = 'true';
        });
        map.on('error', () => {
          if (active) latest.current.fail();
        });
        map.on('click', (e) => {
          const point = { latitude: e.lngLat.lat, longitude: e.lngLat.wrap().lng };
          if (latest.current.pick) latest.current.pick(point);
          else if (!featureFlags.desktopProjectInfoLayoutEnabled && latest.current.draft)
            latest.current.change(point);
        });
        // A layer choice made during startup must be applied once the raster source exists.
        map.once('style.load', () => {
          if (active) setView({ map, gl });
        });
      })
      .catch(() => {
        if (active) latest.current.fail();
      });
    return () => {
      active = false;
      cleanup?.();
    };
  }, [host.mapTile, sessionId, languageId]);
  useEffect(() => {
    if (!view || sourceKey.current === connectionKey) return;
    const source = view.map.getSource<import('maplibre-gl').RasterTileSource>('osm');
    if (!source) return;
    if (root.current) delete root.current.dataset.loaded;
    sourceKey.current = connectionKey;
    source.setTiles([scheme + '://' + connectionKey + '/{z}/{x}/{y}']);
  }, [connectionKey, view]);
  const points = draft ? [...places.filter((p) => p.id !== draft.id), draft] : places;
  const numbered = featureFlags.desktopProjectInfoLayoutEnabled
    ? places.filter((p) => p.latitude !== null && p.longitude !== null)
    : places;
  const coords = JSON.stringify(
    points.map((p) => [
      p.id,
      p.longitude,
      p.latitude,
      p.description,
      numbered.findIndex((o) => o.id === p.id) + 1 || numbered.length + 1,
    ]),
  );
  const editing = draft?.id;
  useEffect(() => {
    if (!view) return;
    const { gl, map } = view;
    const markers: import('maplibre-gl').Marker[] = [];
    const bounds = new gl.LngLatBounds();
    for (const [id, lng, lat, description, n] of JSON.parse(coords) as [
      string,
      number | null,
      number | null,
      string | null,
      number,
    ][]) {
      if (lng === null || lat === null || Math.abs(lng) > 180 || Math.abs(lat) > 90) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'directory-pin';
      button.textContent = String(n);
      button.id = 'map-place-' + id;
      button.setAttribute('aria-label', t(locale, 'app.directory.place') + ' ' + n);
      button.setAttribute('aria-pressed', String(id === selected));
      if (featureFlags.desktopProjectInfoLayoutEnabled && selected === id && description) {
        const tag = document.createElement('span');
        tag.className = 'place-pin-label';
        tag.textContent = description;
        button.append(tag);
      }
      button.onclick = (e) => {
        e.stopPropagation();
        if (editing === undefined) latest.current.select(id);
      };
      const marker = new gl.Marker({ element: button, draggable: id === editing })
        .setLngLat([lng, lat])
        .addTo(map);
      marker.on('dragend', () => {
        const p = marker.getLngLat().wrap();
        latest.current.change({ latitude: p.lat, longitude: p.lng });
      });
      markers.push(marker);
      if (featureFlags.desktopProjectInfoLayoutEnabled || !selected || selected === id)
        bounds.extend([lng, lat]);
    }
    if (
      !featureFlags.desktopProjectInfoLayoutEnabled ||
      fitted.current?.map !== map ||
      fitted.current.overview !== overview
    ) {
      if (!bounds.isEmpty()) map.fitBounds(bounds, { maxZoom: 12, padding: 48, animate: false });
      fitted.current = { map, overview };
    }
    return () => markers.forEach((marker) => marker.remove());
  }, [coords, selected, editing, view, overview, locale]);
  return (
    <>
      <div className="directory-canvas" data-picking={!!pick} ref={root} />
      <IconTipTrigger label={t(locale, 'app.directory.all')}>
        <PanelButton
          className="directory-overview"
          aria-label={t(locale, 'app.directory.all')}

          onClick={() => {
            select('');
            showAll((n) => n + 1);
          }}
        >
          {featureFlags.desktopProjectInfoLayoutEnabled ? (
            <JieyuIcon name="Maximize" className={JIEYU_ICON_INLINE} />
          ) : (
            t(locale, 'app.directory.all')
          )}
        </PanelButton>
      </IconTipTrigger>
    </>
  );
}
