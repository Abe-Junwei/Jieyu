import { featureFlags } from '../ai/config/featureFlags';
import { useEffect, useRef, useState } from 'react';
import { FormField } from '../components/ui/FormField';
import { PanelButton } from '../components/ui/PanelButton';
import type {
  BasemapConnection,
  BasemapSummary,
  DesktopReadHost,
} from '../desktop/projectReadHost';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { t, useLocale } from '../i18n';
import { DirectoryInput } from './DirectoryInput';

export function DesktopBasemapSettings({
  current,
  setBasemap,
  changed,
  close,
}: {
  current: BasemapSummary | null;
  setBasemap: NonNullable<DesktopReadHost['setBasemap']>;
  changed: (connection: BasemapSummary | null) => void;
  close: () => void;
}) {
  const locale = useLocale();
  const [provider, setProvider] = useState(current?.provider ?? '');
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const source = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    source.current?.focus();
  }, []);
  async function save(value: BasemapConnection | null) {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      changed(await setBasemap(value));
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }
  return (
    <form
      onKeyDownCapture={protectCompositionEnter}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        if (provider === 'osm') void save({ provider });
        if (provider === 'xyz')
          void save({
            provider,
            template: String(data.get('template') ?? ''),
            attribution: String(data.get('credit') ?? ''),
          });
      }}
    >
      <FormField label={t(locale, 'app.directory.basemap')}>
        <select
          ref={source}
          disabled={pending}
          required
          value={provider}
          onChange={(e) => setProvider(e.target.value)}
        >
          <option value="">—</option>
          <option value="osm">{t(locale, 'app.directory.osmPreset')}</option>
          <option value="xyz">{t(locale, 'app.directory.customXyz')}</option>
        </select>
      </FormField>
      {provider === 'xyz' && (
        <>
          <p>{t(locale, 'app.directory.xyzHelp')}</p>
          <FormField label={t(locale, 'app.directory.xyzUrl')}>
            <DirectoryInput
              name="template"
              type="password"
              autoComplete="off"
              maxLength={2048}
              required
              disabled={pending}
            />
          </FormField>
          <FormField label={t(locale, 'app.directory.xyzCredit')}>
            <DirectoryInput
              name="credit"
              defaultValue={current?.attribution}
              maxLength={180}
              required
              disabled={pending}
            />
          </FormField>
        </>
      )}
      <div className="directory-row">
        <PanelButton variant="ghost" type="button" disabled={pending} onClick={close}>
          {t(locale, 'app.directory.back')}
        </PanelButton>
        {current &&
          (!featureFlags.desktopProjectInfoLayoutEnabled || current.provider === 'xyz') && (
            <PanelButton
              variant="ghost"
              type="button"
              disabled={pending}
              onClick={() => void save(null)}
            >
              {t(
                locale,
                featureFlags.desktopProjectInfoLayoutEnabled
                  ? 'app.projectInfo.resetMap'
                  : 'app.directory.removeBasemap',
              )}
            </PanelButton>
          )}
        <PanelButton type="submit" disabled={pending || !provider}>
          {t(locale, 'app.directory.saveBasemap')}
        </PanelButton>
      </div>
      {failed && <p role="alert">{t(locale, 'app.directory.basemapError')}</p>}
    </form>
  );
}
