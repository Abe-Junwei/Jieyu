import { OnlineMap } from './DistributionMapView';
import { usePlaceTools, type PickPoint } from './usePlaceTools';
import { DistributionMapPanel } from './DistributionMapPanel';
import { featureFlags } from '../ai/config/featureFlags';
import { useEffect, useRef, useState } from 'react';
import type { Place } from '../app/desktopProjectReadPageAccess';
import type { BasemapSummary, DesktopReadHost } from '../desktop/projectReadHost';
import { PanelButton } from '../components/ui/PanelButton';
import { DesktopBasemapSettings } from './DesktopBasemapSettings';
import { useLocale, t } from '../i18n';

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
          note={tools.note}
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
