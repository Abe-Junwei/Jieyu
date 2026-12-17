import { PanelButton } from '../components/ui/PanelButton';
import { FormDisclosure } from '../components/ui/FormDisclosure';
import type { Place } from '../app/desktopProjectReadPageAccess';
import { t, tf, useLocale } from '../i18n';
import { getCountryOptions } from './languageMetadataWorkspace.country';
export function DistributionPlaces({
  places,
  selected,
  start,
}: {
  places: Place[];
  selected: string;
  start: (p: Place) => void;
}) {
  const locale = useLocale();
  const countries = getCountryOptions(locale);
  const numbered = places.filter((p) => p.latitude !== null && p.longitude !== null);
  const title = t(locale, 'app.projectInfo.allPlaces');
  return (
    <FormDisclosure
      initial
      title={title}
      caption={tf(locale, 'app.info.places', { count: places.length })}
    >
      {!places.length ? (
        <p>{t(locale, 'app.directory.empty')}</p>
      ) : (
        <table className="observation-table distribution-table" aria-label={title}>
          <thead>
            <tr>
              {(
                [
                  'app.directory.place',
                  'app.directory.country',
                  'app.projectInfo.coordinates',
                  'app.info.actions',
                ] as const
              ).map((k) => (
                <th key={k} scope="col">
                  {t(locale, k)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {places.map((place, index) => {
              const country =
                countries.find((c) => c.value === place.country_code)?.label ?? place.country_code;
              const name = place.description || country || t(locale, 'app.directory.place');
              const number = numbered.indexOf(place) + 1;
              const mapped = number > 0;
              return (
                <tr
                  key={place.id}
                  id={'place-' + place.id}
                  className="distribution-place"
                  aria-current={place.id === selected}
                  tabIndex={-1}
                >
                  <th scope="row">
                    <div>
                      {mapped && <span className="directory-pin">{number}</span>}
                      {name}
                    </div>
                  </th>
                  <td>{country || '—'}</td>
                  <td>
                    {mapped
                      ? [place.latitude, place.longitude].join(', ')
                      : t(locale, 'app.projectInfo.unmarked')}
                  </td>
                  <td>
                    <PanelButton
                      variant="ghost"
                      size="compact"
                      aria-label={
                        t(locale, 'app.directory.edit') + ' · ' + name + ' ' + (index + 1)
                      }
                      onClick={() => start(place)}
                    >
                      {t(locale, 'app.directory.edit')}
                    </PanelButton>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </FormDisclosure>
  );
}
