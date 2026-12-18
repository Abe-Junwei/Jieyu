import { useEffect, useRef, useState } from 'react';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { FormGrid } from '../components/ui/FormLayout';
import type { DesktopReadHost, PlaceSearchSummary } from '../desktop/projectReadHost';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { t, useLocale } from '../i18n';
import { DirectoryInput } from './DirectoryInput';

export function PlaceProviderForm({
  host,
  config,
  close,
  saved,
}: {
  host: DesktopReadHost;
  config: PlaceSearchSummary | null;
  close: () => void;
  saved: (value: PlaceSearchSummary | null) => void;
}) {
  const locale = useLocale();
  const [provider, setProvider] = useState(config?.provider ?? 'locationiq');
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const source = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    source.current?.focus();
  }, []);
  async function save(value: string | null) {
    if (!host.setPlaceSearchConfig || pending) return;
    setPending(true);
    setFailed(false);
    try {
      saved(
        await host.setPlaceSearchConfig(
          value === null
            ? null
            : provider === 'locationiq'
              ? { provider, token: value }
              : { provider, endpoint: value },
        ),
      );
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }
  return (
    <form
      className="place-provider"
      onKeyDownCapture={protectCompositionEnter}
      onSubmit={(event) => {
        event.preventDefault();
        void save(String(new FormData(event.currentTarget).get('providerValue') ?? ''));
      }}
    >
      <h3>{t(locale, 'app.directory.placeSettings')}</h3>
      {!config && <p className="place-tools-note">{t(locale, 'app.directory.setupHint')}</p>}
      <FormGrid>
        <FormField label={t(locale, 'app.directory.searchSettings')}>
          <select
            ref={source}
            value={provider}
            disabled={pending}
            onChange={(e) => {
              setFailed(false);
              setProvider(e.target.value === 'nominatim' ? 'nominatim' : 'locationiq');
            }}
          >
            <option value="locationiq">{t(locale, 'app.directory.locationIq')}</option>
            <option value="nominatim">{t(locale, 'app.directory.nominatim')}</option>
          </select>
        </FormField>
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
      </FormGrid>
      {failed && <p role="alert">{t(locale, 'app.directory.searchSettingsError')}</p>}
      <div className="form-inline-actions">
        {provider === 'locationiq' && (
          <a href="https://my.locationiq.com/" target="_blank" rel="noreferrer">
            {t(locale, 'app.directory.getSearchToken')}
          </a>
        )}
        {config && (
          <PanelButton variant="ghost" disabled={pending} onClick={() => void save(null)}>
            {t(locale, 'app.directory.removeSearchSettings')}
          </PanelButton>
        )}
        <PanelButton variant="ghost" disabled={pending} onClick={close}>
          {t(locale, 'app.directory.back')}
        </PanelButton>
        <PanelButton variant="primary" type="submit" disabled={pending}>
          {t(locale, 'app.directory.saveSearchSettings')}
        </PanelButton>
      </div>
    </form>
  );
}
