import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { BasemapSummary } from '../desktop/projectReadHost';
import { FormSectionHeading } from '../components/ui/FormLayout';
import { PanelButton } from '../components/ui/PanelButton';
import { t, useLocale } from '../i18n';
import type { MapProps } from './DesktopPlaceMap';

export function DistributionMapPanel({
  connection,
  configure,
  configuring,
  control,
  settings,
  tools,
  note,
  children,
  failed,
  retry,
  host,
}: MapProps & {
  connection: BasemapSummary | null | undefined;
  configure: () => void;
  configuring: boolean;
  control: RefObject<HTMLButtonElement | null>;
  settings: ReactNode;
  tools: ReactNode;
  note: ReactNode;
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
  return (
    <section className="distribution-map-panel" ref={root}>
      <div className="distribution-map-heading">
        <FormSectionHeading>{t(locale, 'app.projectInfo.map')}</FormSectionHeading>
      </div>
      {!configuring && tools}
      {configuring ? (
        settings
      ) : (
        <div className="distribution-map-body">
          <div className="directory-map">
            {' '}
            {!configuring && (
              <PanelButton
                ref={control}
                className="place-basemap"
                aria-label={t(locale, 'app.projectInfo.switchMap')}

                disabled={!host.setBasemap || connection === undefined}
                onClick={configure}
              >
                {connection?.provider === 'osm'
                  ? 'OpenStreetMap'
                  : t(locale, 'app.projectInfo.switchMap')}
                <JieyuIcon name="ChevronDown" className={JIEYU_ICON_INLINE} />
              </PanelButton>
            )}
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
        </div>
      )}
      {!configuring && note}
      {connection?.sessionOnly && !configuring && (
        <p>{t(locale, 'app.directory.basemapSessionOnly')}</p>
      )}
    </section>
  );
}
