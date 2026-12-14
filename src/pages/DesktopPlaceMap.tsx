import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { DirectoryInput } from './DirectoryInput';
import { useEffect, useRef, useState } from 'react';
import type { Place } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost, PlaceSuggestion } from '../desktop/projectReadHost';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { useLocale, t } from '../i18n';
import type { Map as MapView } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

interface Props {
  host: DesktopReadHost;
  sessionId: string;
  languageId: string;
  places: Place[];
  draft: Place | null;
  selected: string;
  select: (id: string) => void;
  change: (values: Partial<Place>) => void;
}
const scheme = 'jieyu-distribution';
function OnlineMap({
  host,
  sessionId,
  languageId,
  places,
  draft,
  selected,
  select,
  change,
  fail,
}: Props & { fail: () => void }) {
  const locale = useLocale();
  const root = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<{ map: MapView; gl: typeof import('maplibre-gl') } | null>(null);
  const [overview, showAll] = useState(0);
  const latest = useRef({ draft, select, change, fail });
  useEffect(() => {
    latest.current = { draft, select, change, fail };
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
          const bytes = await host.mapTile!(sessionId, languageId, url.slice(scheme.length + 3));
          controller.signal.throwIfAborted();
          return { data: await createImageBitmap(new Blob([bytes], { type: 'image/png' })) };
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
                tiles: [scheme + '://{z}/{x}/{y}'],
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
          if (latest.current.draft)
            latest.current.change({ latitude: e.lngLat.lat, longitude: e.lngLat.wrap().lng });
        });
        setView({ map, gl });
      })
      .catch(() => {
        if (active) latest.current.fail();
      });
    return () => {
      active = false;
      cleanup?.();
    };
  }, [host.mapTile, sessionId, languageId]);
  const points = draft ? [...places.filter((p) => p.id !== draft.id), draft] : places;
  const coords = JSON.stringify(
    points.map((p) => [
      p.id,
      p.longitude,
      p.latitude,
      places.findIndex((o) => o.id === p.id) + 1 || places.length + 1,
    ]),
  );
  const editing = draft?.id;
  useEffect(() => {
    if (!view) return;
    const { gl, map } = view;
    const markers: import('maplibre-gl').Marker[] = [];
    const bounds = new gl.LngLatBounds();
    for (const [id, lng, lat, n] of JSON.parse(coords) as [
      string,
      number | null,
      number | null,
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
      if (!selected || selected === id) bounds.extend([lng, lat]);
    }
    if (!bounds.isEmpty()) map.fitBounds(bounds, { maxZoom: 12, padding: 48, animate: false });
    return () => markers.forEach((marker) => marker.remove());
  }, [coords, selected, editing, view, overview, locale]);
  return (
    <>
      <div className="directory-canvas" ref={root} />
      <PanelButton
        className="directory-overview"
        onClick={() => {
          select('');
          showAll((n) => n + 1);
        }}
      >
        {t(locale, 'app.directory.all')}
      </PanelButton>
    </>
  );
}
function Search({
  host,
  sessionId,
  languageId,
  change,
  close,
}: {
  host: DesktopReadHost;
  sessionId: string;
  languageId: string;
  change: Props['change'];
  close: () => void;
}) {
  const locale = useLocale();
  const [items, setItems] = useState<PlaceSuggestion[] | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <form
      onKeyDownCapture={protectCompositionEnter}
      onSubmit={(e) => {
        e.preventDefault();
        if (!host.searchPlace || pending) return;
        const query = String(new FormData(e.currentTarget).get('query'));
        setPending(true);
        setFailed(false);
        setItems(null);
        void host
          .searchPlace(sessionId, languageId, query, locale)
          .then(setItems)
          .catch(() => setFailed(true))
          .finally(() => setPending(false));
      }}
    >
      <p>Nominatim · {t(locale, 'app.directory.disclose')}</p>
      <FormField label={t(locale, 'app.directory.query')}>
        <DirectoryInput
          name="query"
          pattern=".*\S.*"
          required
          maxLength={160}
          disabled={pending}
          onChange={() => {
            setItems(null);
            setFailed(false);
          }}
        />
      </FormField>
      <div>
        <PanelButton onClick={close}>{t(locale, 'app.directory.back')}</PanelButton>
        <PanelButton type="submit" disabled={pending}>
          {t(locale, 'app.directory.online')}
        </PanelButton>
      </div>
      {failed && <p role="alert">{t(locale, 'app.directory.searchError')}</p>}
      {items?.length === 0 && <p>{t(locale, 'app.directory.empty')}</p>}
      {items?.map((item, i) => (
        <div className="directory-row" key={i}>
          {item.description}
          <PanelButton
            onClick={() => {
              change(item);
              close();
            }}
          >
            {t(locale, 'app.directory.choose')}
          </PanelButton>
        </div>
      ))}
    </form>
  );
}
export function DesktopPlaceMap(props: Props) {
  const locale = useLocale();
  const [state, setState] = useState<'idle' | 'online' | 'failed'>('idle');
  const [search, setSearch] = useState(false);
  useEffect(() => {
    if (!props.draft) setSearch(false);
  }, [props.draft]);
  return (
    <>
      <div className="directory-map">
        {state === 'online' ? (
          <OnlineMap {...props} fail={() => setState('failed')} />
        ) : (
          <>
            <strong>{t(locale, 'app.directory.map')} · OpenStreetMap</strong>
            <p role={state === 'failed' ? 'alert' : undefined}>
              {t(locale, state === 'idle' ? 'app.directory.privacy' : 'app.directory.offline')}
            </p>
            <PanelButton
              variant="ghost"
              size={state === 'failed' ? 'compact' : 'default'}
              onClick={() => setState('online')}
            >
              {t(locale, state === 'idle' ? 'app.directory.load' : 'app.directory.retry')}
            </PanelButton>
          </>
        )}
      </div>
      {props.draft &&
        (search ? (
          <Search
            sessionId={props.sessionId}
            languageId={props.languageId}
            host={props.host}
            change={props.change}
            close={() => setSearch(false)}
          />
        ) : (
          <div className="directory-row">
            {state === 'online' && t(locale, 'app.directory.hint')}
            <PanelButton variant="ghost" onClick={() => setSearch(true)}>
              {t(locale, 'app.directory.online')}
            </PanelButton>
          </div>
        ))}
      <small>© OpenStreetMap contributors · ODbL · openstreetmap.org/copyright</small>
    </>
  );
}
