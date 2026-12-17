import { DistributionMapPanel } from './DistributionMapPanel';
import { featureFlags } from '../ai/config/featureFlags';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { DirectoryInput } from './DirectoryInput';
import { useEffect, useRef, useState } from 'react';
import type { Place } from '../app/desktopProjectReadPageAccess';
import type {
  BasemapSummary,
  DesktopReadHost,
  PlaceSearchSummary,
  PlaceSuggestion,
} from '../desktop/projectReadHost';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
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
  connectionKey,
}: MapProps & { fail: () => void; connectionKey: string }) {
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
  change: MapProps['change'];
  close: () => void;
}) {
  const locale = useLocale();
  const [items, setItems] = useState<PlaceSuggestion[] | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [config, setConfig] = useState<PlaceSearchSummary | null | undefined>(undefined);
  const [settings, setSettings] = useState(false);
  const [provider, setProvider] = useState<'locationiq' | 'nominatim'>('locationiq');
  useEffect(() => {
    let active = true;
    void host.getPlaceSearchConfig?.().then(
      (value) => {
        if (active) setConfig(value);
      },
      () => {
        if (active) setConfig(null);
      },
    );
    return () => {
      active = false;
    };
  }, [host]);
  if (config === undefined) {
    return (
      <PanelButton variant="ghost" onClick={close}>
        {t(locale, 'app.directory.back')}
      </PanelButton>
    );
  }
  if (config === null || settings) {
    async function save(value: string | null) {
      if (!host.setPlaceSearchConfig || pending) return;
      setPending(true);
      setFailed(false);
      try {
        setConfig(
          await host.setPlaceSearchConfig(
            value === null
              ? null
              : provider === 'locationiq'
                ? { provider, token: value }
                : { provider, endpoint: value },
          ),
        );
        setSettings(false);
        setItems(null);
      } catch {
        setFailed(true);
      } finally {
        setPending(false);
      }
    }
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save(String(new FormData(event.currentTarget).get('providerValue') ?? ''));
        }}
      >
        <FormField label={t(locale, 'app.directory.searchSettings')}>
          <select
            value={provider}
            disabled={pending}
            onChange={(event) =>
              setProvider(event.target.value === 'nominatim' ? 'nominatim' : 'locationiq')
            }
          >
            <option value="locationiq">{t(locale, 'app.directory.locationIq')}</option>
            <option value="nominatim">{t(locale, 'app.directory.nominatim')}</option>
          </select>
        </FormField>
        {provider === 'locationiq' && (
          <a href="https://my.locationiq.com/" target="_blank" rel="noreferrer">
            {t(locale, 'app.directory.getSearchToken')}
          </a>
        )}
        <FormField
          label={t(
            locale,
            provider === 'locationiq'
              ? 'app.directory.searchToken'
              : 'app.directory.searchEndpoint',
          )}
        >
          <DirectoryInput
            key={provider}
            name="providerValue"
            type={provider === 'locationiq' ? 'password' : 'url'}
            defaultValue={
              provider === 'nominatim' && config?.provider === 'nominatim' ? config.endpoint : ''
            }
            autoComplete="off"
            required
            disabled={pending}
          />
        </FormField>
        <div className="directory-row">
          <PanelButton
            variant="ghost"
            type="button"
            onClick={
              config
                ? () => {
                    setFailed(false);
                    setSettings(false);
                  }
                : close
            }
          >
            {t(locale, 'app.directory.back')}
          </PanelButton>
          {config && (
            <PanelButton
              variant="ghost"
              type="button"
              disabled={pending}
              onClick={() => void save(null)}
            >
              {t(locale, 'app.directory.removeSearchSettings')}
            </PanelButton>
          )}
          <PanelButton type="submit" disabled={pending}>
            {t(locale, 'app.directory.saveSearchSettings')}
          </PanelButton>
        </div>
        {failed && <p role="alert">{t(locale, 'app.directory.searchSettingsError')}</p>}
      </form>
    );
  }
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
          .searchPlace(sessionId, languageId, query, locale, config)
          .then(setItems)
          .catch(() => setFailed(true))
          .finally(() => setPending(false));
      }}
    >
      <p>
        {t(locale, 'app.directory.disclose')}{' '}
        {config.provider === 'nominatim' && new URL(config.endpoint).host}
      </p>
      {config.sessionOnly && <p>{t(locale, 'app.directory.searchSessionOnly')}</p>}
      {config.provider === 'locationiq' && (
        <a href="https://locationiq.com/" target="_blank" rel="noreferrer">
          {t(locale, 'app.directory.searchAttribution')}
        </a>
      )}
      <PanelButton
        variant="ghost"
        type="button"
        disabled={pending}
        onClick={() => {
          setFailed(false);
          setProvider(config.provider);
          setSettings(true);
        }}
      >
        {t(locale, 'app.directory.searchSettings')}
      </PanelButton>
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
    </>
  );
}
