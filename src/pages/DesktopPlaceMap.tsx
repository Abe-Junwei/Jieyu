import { usePlaceTools, type PickPoint } from './usePlaceTools';
import { DistributionMapPanel } from './DistributionMapPanel';
import { featureFlags } from '../ai/config/featureFlags';
import { useEffect, useRef, useState } from 'react';
import type { Place } from '../app/desktopProjectReadPageAccess';
import type { BasemapSummary, DesktopReadHost } from '../desktop/projectReadHost';
import { PanelButton } from '../components/ui/PanelButton';
import { DesktopBasemapSettings } from './DesktopBasemapSettings';
import { useLocale, t } from '../i18n';
import type { Map as MapView } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

export interface MapProps {
  describe?: (p: Place) => string;
  host: DesktopReadHost;
  sessionId: string;
  languageId: string;
  places: Place[];
  draft: Place | null;
  selected: string;
  select: (id: string) => void;
  change: (values: Partial<Place>, picking?: boolean) => void;
  setResolving: (pending: boolean) => void;
  resolvePoint: (point: PickPoint, id: string, name: string, country: string | null) => void;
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
          const bytes = await host.mapTile!(
            sessionId,
            languageId,
            url.slice(scheme.length + 3),
            connectionKey,
          );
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
          const point = { latitude: e.lngLat.lat, longitude: e.lngLat.wrap().lng };
          if (latest.current.pick) latest.current.pick(point);
          else if (!featureFlags.desktopProjectInfoLayoutEnabled && latest.current.draft)
            latest.current.change(point);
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
  }, [host.mapTile, sessionId, languageId, connectionKey]);
  const points = draft ? [...places.filter((p) => p.id !== draft.id), draft] : places;
  const numbered = featureFlags.desktopProjectInfoLayoutEnabled
    ? places.filter((p) => p.latitude !== null && p.longitude !== null)
    : places;
  const coords = JSON.stringify(
    points.map((p) => [
      p.id,
      p.longitude,
      p.latitude,
      numbered.findIndex((o) => o.id === p.id) + 1 || numbered.length + 1,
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
      <div className="directory-canvas" data-picking={!!pick} ref={root} />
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
export function DesktopPlaceMap(props: MapProps) {
  const locale = useLocale();
  const modern = featureFlags.desktopProjectInfoLayoutEnabled;
  const [state, setState] = useState<'idle' | 'online' | 'failed'>('idle');
  const [connection, setConnection] = useState<BasemapSummary | null>();
  const [configuring, configure] = useState(false);
  const loadButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const [search, setSearch] = useState(false);
  const { getBasemap, setBasemap } = props.host;
  const tools = usePlaceTools(
    props,
    modern,
    search,
    () => setSearch(false),
    !configuring && state === 'online' && !!connection,
  );
  useEffect(() => {
    let mounted = true;
    void getBasemap?.().then(
      (value) => {
        if (mounted) {
          setConnection(value);
          if (modern && value) setState('online');
        }
      },
      () => {
        if (mounted) setConnection(null);
      },
    );
    return () => {
      mounted = false;
    };
  }, [getBasemap, modern]);
  useEffect(() => {
    if (!props.draft) setSearch(false);
  }, [props.draft]);
  useEffect(() => {
    if (!configuring && returnFocus.current) {
      returnFocus.current = false;
      loadButton.current?.focus();
    }
  }, [configuring]);
  const closeSettings = () => {
    returnFocus.current = true;
    configure(false);
  };
  return (
    <>
      {modern ? (
        <DistributionMapPanel
          {...props}
          tools={tools.panel}
          connection={connection}
          failed={state === 'failed'}
          retry={() => setState('online')}
          configuring={configuring}
          configure={() => configure(true)}
          control={loadButton}
          settings={
            configuring &&
            setBasemap && (
              <DesktopBasemapSettings
                current={connection ?? null}
                setBasemap={setBasemap}
                changed={(value) => {
                  setConnection(value);
                  setState('online');
                  closeSettings();
                }}
                close={closeSettings}
              />
            )
          }
        >
          {connection && (
            <OnlineMap
              key={connection.key}
              {...props}
              pick={tools.pick}
              connectionKey={connection.key}
              fail={() => setState('failed')}
            />
          )}
        </DistributionMapPanel>
      ) : (
        <>
          <div className="directory-map">
            {configuring && setBasemap ? (
              <DesktopBasemapSettings
                current={connection ?? null}
                setBasemap={setBasemap}
                changed={(value) => {
                  setConnection(value);
                  closeSettings();
                }}
                close={closeSettings}
              />
            ) : state === 'online' && connection ? (
              <OnlineMap
                {...props}
                connectionKey={connection.key}
                fail={() => setState('failed')}
              />
            ) : (
              <>
                <strong>{t(locale, 'app.directory.map')}</strong>
                <p role={state === 'failed' ? 'alert' : undefined}>
                  {t(locale, state === 'idle' ? 'app.directory.privacy' : 'app.directory.offline')}
                </p>
                {connection && <p>{connection.host}</p>}
                {connection?.sessionOnly && <p>{t(locale, 'app.directory.basemapSessionOnly')}</p>}
                <PanelButton
                  ref={loadButton}
                  variant="ghost"
                  size={state === 'failed' ? 'compact' : 'default'}
                  disabled={!setBasemap || connection === undefined}
                  onClick={() => (connection ? setState('online') : configure(true))}
                >
                  {t(locale, state === 'idle' ? 'app.directory.load' : 'app.directory.retry')}
                </PanelButton>
              </>
            )}
          </div>
          {connection && !configuring && (
            <div className="directory-row">
              {state === 'online' && (
                <small>
                  {connection.provider === 'osm' ? (
                    <a
                      href="https://www.openstreetmap.org/copyright"
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t(locale, 'app.directory.attribution')}
                    </a>
                  ) : (
                    connection.attribution
                  )}
                </small>
              )}
              <PanelButton
                variant="ghost"
                size="compact"
                onClick={() => {
                  setState('idle');
                  configure(true);
                }}
              >
                {t(locale, 'app.directory.basemap')}
              </PanelButton>
            </div>
          )}
        </>
      )}
      {!modern &&
        props.draft &&
        (search ? (
          tools.panel
        ) : (
          <div className="directory-row">
            {state === 'online' && t(locale, 'app.directory.hint')}
            <PanelButton variant="ghost" onClick={() => setSearch(true)}>
              {t(locale, 'app.directory.online')}
            </PanelButton>
          </div>
        ))}
    </>
  );
}
