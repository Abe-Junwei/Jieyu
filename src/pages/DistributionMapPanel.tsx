import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { BasemapSummary } from '../desktop/projectReadHost';
import { FormSectionHeading } from '../components/ui/FormLayout';
import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, useLocale } from '../i18n';
import type { MapProps } from './DesktopPlaceMap';

export function DistributionMapPanel({
  connection,
  configure,
  configuring,
  control,
  settings,
  tools,
  children,
  failed,
  retry,
  host,
  places,
  describe,
  selected,
  select,
  draft,
}: MapProps & {
  connection: BasemapSummary | null | undefined;
  configure: () => void;
  configuring: boolean;
  control: RefObject<HTMLButtonElement | null>;
  settings: ReactNode;
  tools: ReactNode;
  children: ReactNode;
  failed: boolean;
  retry: () => void;
}) {
  const locale = useLocale();
  const root = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  // In narrow mode the detail remains mounted behind the directory. Don't fetch tiles there.
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setVisible(node.clientWidth > 0));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const marked = places.filter((p) => p.latitude !== null && p.longitude !== null);
  const unmarked = places.length - marked.length;
  return (
    <section className="distribution-map-panel" ref={root}>
      <div className="distribution-map-heading">
        <FormSectionHeading>{t(locale, 'app.projectInfo.map')}</FormSectionHeading>
        {!configuring && (
          <PanelButton
            ref={control}
            variant="ghost"
            disabled={!host.setBasemap || connection === undefined}
            onClick={configure}
          >
            {t(locale, 'app.projectInfo.switchMap')}
          </PanelButton>
        )}
      </div>
      {!configuring && tools}
      {configuring ? (
        settings
      ) : (
        <div className="distribution-map-body">
          <div className="directory-map">
            {failed || connection === null || !host.getBasemap ? (
              <div className="distribution-unavailable">
                <p role="alert">{t(locale, 'app.directory.offline')}</p>
                {connection && (
                  <PanelButton variant="ghost" onClick={retry}>
                    {t(locale, 'app.directory.retry')}
                  </PanelButton>
                )}
              </div>
            ) : visible && connection ? (
              <>
                {children}
                <small className="distribution-credit">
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
              </>
            ) : (
              <p role="status">{t(locale, 'app.workspace.loading')}</p>
            )}
          </div>
          {!draft && (
            <div className="distribution-map-index">
              <h3>{t(locale, 'app.projectInfo.onMap')}</h3>
              {!marked.length && <p>{t(locale, 'app.projectInfo.noPoints')}</p>}
              {marked.map((place, index) => (
                <PanelButton
                  key={place.id}
                  className="distribution-place-choice"
                  variant="ghost"
                  aria-pressed={selected === place.id}
                  onClick={() => select(place.id === selected ? '' : place.id)}
                >
                  <span className="directory-pin">{index + 1}</span>
                  {describe?.(place) || place.description || t(locale, 'app.directory.place')}
                </PanelButton>
              ))}
              {!!unmarked && (
                <p>{tf(locale, 'app.projectInfo.missingPoints', { count: unmarked })}</p>
              )}
            </div>
          )}
        </div>
      )}
      {connection?.sessionOnly && !configuring && (
        <p>{t(locale, 'app.directory.basemapSessionOnly')}</p>
      )}
    </section>
  );
}
