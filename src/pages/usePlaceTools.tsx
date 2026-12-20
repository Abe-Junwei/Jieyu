import { usePlaceToolFocus } from './usePlaceToolFocus';
import { IconTipTrigger } from '../components/ui/IconTip';
import { PlaceNote } from './PlaceNote';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { coordinate } from './placeCoordinates';
import { placeRequests } from './placeRequests';
import { useEffect, useRef, useState } from 'react';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import type { PlaceSearchSummary, PlaceSuggestion } from '../desktop/projectReadHost';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { t, useLocale } from '../i18n';
import { DirectoryInput } from './DirectoryInput';
import { PlaceProviderForm } from './PlaceProviderForm';
import type { MapProps } from './DesktopPlaceMap';

export type PickPoint = Pick<PlaceSuggestion, 'latitude' | 'longitude'>;
export function usePlaceTools(
  props: MapProps,
  modern: boolean,
  search: boolean,
  close: () => void,
  ready: boolean,
) {
  const { host, sessionId, languageId, draft, change, resolvePoint } = props;
  const locale = useLocale();
  const enabled = modern || search;
  const [config, setConfig] = useState<PlaceSearchSummary | null>();
  const [settings, setSettings] = useState(false);
  const [pickRequested, setPicking] = useState(false);
  // Keep the draft's pick mode available when the delete confirmation is cancelled.
  const picking = pickRequested && !props.paused;
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [items, setItems] = useState<PlaceSuggestion[] | null>(null);
  const [query, setQuery] = useState('');
  const [lookup, setLookup] = useState<'pending' | 'failed' | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const [requests] = useState(placeRequests);
  const restore = useRef(false);
  const hasDraft = !!draft;
  const { setResolving } = props;
  useEffect(() => {
    setResolving(lookup === 'pending');
  }, [lookup, setResolving]);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void (host.getPlaceSearchConfig?.() ?? Promise.resolve(null)).then(
      (v) => {
        if (active) setConfig(v);
      },
      () => {
        if (active) setConfig(null);
      },
    );
    return () => {
      active = false;
      requests.cancel();
    };
  }, [enabled, host, requests]);
  useEffect(() => {
    if (!hasDraft || !enabled) {
      setSettings(false);
      requests.cancel();
      setLookup(null);
      setPicking(false);
      setItems(null);
      setQuery('');
      setFailed(false);
      setPending(false);
    }
  }, [hasDraft, enabled, requests]);
  useEffect(() => {
    if (!ready) setPicking(false);
  }, [ready]);
  usePlaceToolFocus({
    picking,
    settings,
    results: !!items,
    root,
    restore,
    setSettings,
    setItems,
    setPicking,
  });
  function reset() {
    requests.cancel();
    setPending(false);
    setFailed(false);
    setItems(null);
    setPicking(false);
    setLookup(null);
  }
  function configure() {
    reset();
    setSettings(true);
  }
  function finish() {
    if (!modern && !config) close();
    restore.current = true;
    setSettings(false);
  }
  function chooseResult(item: PlaceSuggestion) {
    reset();
    change(item);
    setQuery('');
    if (!modern) close();
  }
  function pick(point: PickPoint) {
    reset();
    if (!config || !host.reversePlace) return change(point);
    change(point, true);
    setLookup('pending');
    requests.run(
      () =>
        host.reversePlace!(sessionId, languageId, point.latitude, point.longitude, locale, config),
      (result) => {
        setLookup(result ? null : 'failed');
        if (result) resolvePoint(point, draft?.id ?? '', result.description, result.country_code);
      },
      () => setLookup('failed'),
    );
  }
  function submit() {
    if (!config) {
      configure();
      return;
    }
    if (!host.searchPlace || pending || !query.trim()) return;
    reset();
    setPending(true);
    requests.run(
      () => host.searchPlace!(sessionId, languageId, query, locale, config),
      (results) => {
        setPending(false);
        setItems(results);
      },
      () => {
        setPending(false);
        setFailed(true);
      },
    );
  }
  const showSettings = config !== undefined && (settings || (!modern && !config));
  const note = (
    <PlaceNote
      {...{ modern, config, showSettings, picking, pending, lookup }}
      retry={
        draft?.latitude != null && draft.longitude != null
          ? () => pick({ latitude: draft.latitude!, longitude: draft.longitude! })
          : undefined
      }
    />
  );
  const panel = enabled && (
    <div className="place-tools" ref={root}>
      {(modern || (!showSettings && config)) && (
        <form
          className="place-search"
          onKeyDownCapture={protectCompositionEnter}
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="place-search-controls">
            <FormField>
              {modern && <JieyuIcon name="Search" className={JIEYU_ICON_INLINE} />}
              <DirectoryInput
                name="query"
                className="place-query"
                aria-label={t(locale, 'app.directory.query')}
                placeholder={t(locale, 'app.directory.placeSearch')}
                value={query}
                required={!!config}
                pattern=".*\S.*"
                maxLength={160}
                disabled={pending}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setItems(null);
                  setFailed(false);
                }}
              />
            </FormField>
            <PanelButton type="submit" disabled={config === undefined || pending || showSettings}>
              {t(locale, modern ? 'app.directory.submitSearch' : 'app.directory.online')}
            </PanelButton>
            {modern && (
              <PanelButton
                variant={picking ? 'primary' : 'default'}
                aria-pressed={picking}
                disabled={!ready || showSettings || pending || config === undefined}
                onClick={() => {
                  reset();
                  setPicking(!picking);
                }}
              >
                <JieyuIcon name="Crosshair" className={JIEYU_ICON_INLINE} />
                {t(locale, picking ? 'app.directory.stopPicking' : 'app.directory.pickPoint')}
              </PanelButton>
            )}
            <IconTipTrigger label={t(locale, 'app.directory.placeSettings')} suspended={!modern}>
              <PanelButton
                variant="ghost"
                className={modern ? 'place-icon' : ''}
                aria-label={t(
                  locale,
                  modern ? 'app.directory.placeSettings' : 'app.directory.searchSettings',
                )}
                aria-expanded={showSettings}
                disabled={pending || config === undefined || showSettings}
                onClick={configure}
              >
                {modern ? (
                  <JieyuIcon name="Settings" className={JIEYU_ICON_INLINE} />
                ) : (
                  t(locale, 'app.directory.searchSettings')
                )}
              </PanelButton>
            </IconTipTrigger>
            {!modern && (
              <PanelButton variant="ghost" onClick={close}>
                {t(locale, 'app.directory.back')}
              </PanelButton>
            )}
          </div>
          {!modern && note}
          {failed && <div role="alert">{t(locale, 'app.directory.searchError')}</div>}
          {items && (
            <div className="place-results">
              {modern && <h3>{t(locale, 'app.directory.results')}</h3>}
              {!items.length && <div role="status">{t(locale, 'app.directory.empty')}</div>}
              {items.map((item, i) => (
                <div className="form-list-row" key={i}>
                  <div>
                    {item.description}
                    {modern && (
                      <div className="place-coordinates">
                        <span>{coordinate(item.latitude, 'latitude')}</span>
                        <span>{coordinate(item.longitude, 'longitude')}</span>
                      </div>
                    )}
                  </div>
                  <PanelButton
                    variant="subtle"
                    size="compact"
                    aria-description={item.description}
                    onClick={() => chooseResult(item)}
                  >
                    {t(locale, 'app.directory.choose')}
                  </PanelButton>
                </div>
              ))}
              <PanelButton
                variant="subtle"
                size="compact"
                onClick={() => {
                  setItems(null);
                  root.current?.querySelector<HTMLInputElement>('[name=query]')?.focus();
                }}
              >
                {t(locale, 'app.directory.clearResults')}
              </PanelButton>
            </div>
          )}
        </form>
      )}
      {showSettings && (
        <PlaceProviderForm
          key={config?.provider ?? 'new'}
          host={host}
          config={config}
          close={finish}
          saved={(value) => {
            setConfig(value);
            setSettings(false);
            restore.current = modern || !!value;
          }}
        />
      )}
    </div>
  );
  return { panel, note, pick: modern && ready && picking ? pick : undefined };
}
