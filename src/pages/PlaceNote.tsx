import type { PlaceSearchSummary } from '../desktop/projectReadHost';
import { t, tf, useLocale } from '../i18n';
import { PanelButton } from '../components/ui/PanelButton';
export function PlaceNote({
  config,
  picking,
  pending,
  lookup,
  retry,
}: {
  config: PlaceSearchSummary | null | undefined;
  picking: boolean;
  pending: boolean;
  lookup: string | null;
  retry: (() => void) | undefined;
}) {
  const locale = useLocale();
  return (
    <>
      <div className="place-tools-note">
        {config
          ? tf(locale, 'app.directory.pickPrivacy', {
              host: config.provider === 'nominatim' ? new URL(config.endpoint).host : 'LocationIQ',
            })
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
      {picking && <div role="status">{t(locale, 'app.directory.pickHint')}</div>}
      {(pending || lookup === 'pending') && (
        <div role="status">
          {t(locale, pending ? 'app.workspace.loading' : 'app.directory.pickPending')}
        </div>
      )}
      {lookup === 'failed' && (
        <div role="alert">
          {t(locale, 'app.directory.pickFailed')}
          {retry && (
            <PanelButton variant="subtle" size="compact" icon="RotateCcw" onClick={retry}>
              {t(locale, 'app.directory.retry')}
            </PanelButton>
          )}
        </div>
      )}
    </>
  );
}
