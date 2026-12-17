import { placeRequests } from './placeRequests';
import { useEffect, useRef, useState } from 'react';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import type { PlaceSearchSummary, PlaceSuggestion } from '../desktop/projectReadHost';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { t, tf, useLocale } from '../i18n';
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
  const [picking, setPicking] = useState(false);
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
  useEffect(() => {
    if (!picking) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setPicking(false);
        root.current?.querySelector<HTMLButtonElement>('[aria-pressed]')?.focus();
      }
    };
    document.addEventListener('keydown', escape, true);
    return () => document.removeEventListener('keydown', escape, true);
  }, [picking]);
  useEffect(() => {
    if (restore.current && !settings) {
      restore.current = false;
      root.current?.querySelector<HTMLInputElement>('[name=query]')?.focus();
    }
  }, [settings, config]);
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
              <DirectoryInput
                name="query"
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
              {t(locale, 'app.directory.online')}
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
                {t(locale, picking ? 'app.directory.stopPicking' : 'app.directory.pickPoint')}
              </PanelButton>
            )}
            <PanelButton
              variant="ghost"
              aria-expanded={showSettings}
              disabled={pending || config === undefined || showSettings}
              onClick={configure}
            >
              {t(locale, modern ? 'app.directory.placeSettings' : 'app.directory.searchSettings')}
            </PanelButton>
            {!modern && (
              <PanelButton variant="ghost" onClick={close}>
                {t(locale, 'app.directory.back')}
              </PanelButton>
            )}
          </div>
          {!showSettings && (
            <div className="place-tools-note">
              {config
                ? modern
                  ? tf(locale, 'app.directory.pickPrivacy', {
                      host:
                        config.provider === 'nominatim'
                          ? new URL(config.endpoint).host
                          : 'LocationIQ',
                    })
                  : t(locale, 'app.directory.disclose') +
                    ' ' +
                    (config.provider === 'nominatim' ? new URL(config.endpoint).host : '')
                : config === undefined
                  ? t(locale, 'app.workspace.loading')
                  : t(locale, 'app.directory.pickLocal')}
              {config?.provider === 'locationiq' && (
                <>
                  {' '}
                  <a href="https://locationiq.com/" target="_blank" rel="noreferrer">
                    {t(locale, 'app.directory.searchAttribution')}
                  </a>
                </>
              )}
              {config?.sessionOnly && <p>{t(locale, 'app.directory.searchSessionOnly')}</p>}
            </div>
          )}
          {picking && <div role="status">{t(locale, 'app.directory.pickHint')}</div>}
          {(pending || lookup === 'pending') && (
            <div role="status">
              {t(locale, pending ? 'app.workspace.loading' : 'app.directory.pickPending')}
            </div>
          )}
          {lookup === 'failed' && <div role="alert">{t(locale, 'app.directory.pickFailed')}</div>}
          {failed && <div role="alert">{t(locale, 'app.directory.searchError')}</div>}
          {items && (
            <div className="place-results">
              {!items.length && <div role="status">{t(locale, 'app.directory.empty')}</div>}
              {items.map((item, i) => (
                <div className="form-list-row" key={i}>
                  <span>{item.description}</span>
                  <PanelButton size="compact" onClick={() => chooseResult(item)}>
                    {t(locale, 'app.directory.choose')}
                  </PanelButton>
                </div>
              ))}
              <PanelButton
                variant="ghost"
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
  return { panel, pick: modern && ready && picking ? pick : undefined };
}
