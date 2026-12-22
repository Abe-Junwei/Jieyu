import type { AssetCatalogItem } from '../app/desktopProjectReadPageAccess';
import { t, tf, useLocale } from '../i18n';

export function DesktopAssetSensitivity({
  value,
  mode,
}: {
  value: AssetCatalogItem['sensitivity'];
  mode: 'card' | 'info' | 'uses';
}) {
  const locale = useLocale();
  const people = value?.consentPeople;
  if (mode === 'uses' && people == null) return null;
  const sharedOnly = people === 0 && value?.linkedElsewhere;
  if (mode === 'uses' && people === 0)
    return <p>{t(locale, sharedOnly ? 'app.assets.otherUse' : 'app.assets.retainedUse')}</p>;
  if (mode === 'card' && !value) return null;
  const consent = t(locale, 'app.assets.consent');
  return (
    <section className="desktop-asset-use-group">
      {mode === 'uses' ? (
        <h3 className="dashboard-info-note">{consent} · 1</h3>
      ) : (
        <>
          {mode === 'info' && (
            <span className="dialog-field-label">{t(locale, 'app.assets.sensitivity')}</span>
          )}
          <div className="desktop-asset-labels">
            {!value && t(locale, 'app.assets.noSensitivity')}
            {people != null && (
              <>
                <span>{consent}</span>
                {mode === 'card' &&
                  t(
                    locale,
                    people
                      ? 'app.assets.linked'
                      : sharedOnly
                        ? 'app.assets.otherLinked'
                        : 'app.assets.unlinked',
                  )}
              </>
            )}
            {value?.identity && <span>{t(locale, 'app.assets.identity')}</span>}
            {value?.confidentialAgreement && (
              <span>{t(locale, 'app.assets.confidentialAgreement')}</span>
            )}
          </div>
        </>
      )}
      {mode !== 'card' &&
        people != null &&
        (people > 0 ? (
          <>
            <p>
              {people === 1
                ? t(locale, 'app.assets.onePerson')
                : tf(locale, 'app.assets.people', { count: people })}
            </p>
            <p>{t(locale, 'app.assets.protected')}</p>
            {mode === 'uses' && <p>{t(locale, 'app.assets.readOnlyProof')}</p>}
          </>
        ) : (
          <p>{t(locale, sharedOnly ? 'app.assets.otherProof' : 'app.assets.retained')}</p>
        ))}
    </section>
  );
}
