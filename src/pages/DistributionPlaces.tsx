import { FormDeleteConfirmation } from '../components/ui/FormLayout';
import { IconTipTrigger } from '../components/ui/IconTip';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { PanelButton } from '../components/ui/PanelButton';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { coordinate } from './placeCoordinates';
import type { Place } from '../app/desktopProjectReadPageAccess';
import { t, tf, useLocale } from '../i18n';
import { getCountryOptions } from './languageMetadataWorkspace.country';
export function DistributionPlaces({
  places,
  selected,
  start,
  remove,
  add,
  select,
  create,
}: {
  add: React.Ref<HTMLButtonElement>;
  create: () => void;
  select: (id: string) => void;
  places: Place[];
  selected: string;
  start: (p: Place) => void;
  remove: (p: Place) => void;
}) {
  const locale = useLocale();
  const countries = getCountryOptions(locale);
  const numbered = places.filter((p) => p.latitude !== null && p.longitude !== null);
  const title = t(locale, 'app.projectInfo.allPlaces');
  return (
    <section className="place-records">
      <div className="place-heading">
        <h3>{title}</h3>
        <PanelButton variant="subtle" ref={add} onClick={create}>
          <JieyuIcon name="Plus" className={JIEYU_ICON_INLINE} />
          {t(locale, 'app.directory.addPlace')}
        </PanelButton>
      </div>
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
                ] as const
              ).map((k) => (
                <th key={k} scope="col">
                  {t(locale, k)}
                </th>
              ))}
              <th scope="col" aria-label={t(locale, 'app.info.actions')} />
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
                  tabIndex={0}
                  onClick={() => select(place.id)}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && e.key === 'Enter') select(place.id);
                  }}
                >
                  <th scope="row">
                    <div>
                      <span className="directory-pin">{mapped ? number : '–'}</span>
                      {name}
                    </div>
                  </th>
                  <td>{country || '—'}</td>
                  <td>
                    {place.latitude !== null && place.longitude !== null ? (
                      <div className="place-coordinates">
                        <span>{coordinate(place.latitude, 'latitude')}</span>
                        <span>{coordinate(place.longitude, 'longitude')}</span>
                      </div>
                    ) : (
                      t(locale, 'app.projectInfo.unmarked')
                    )}
                  </td>
                  <td>
                    <div className="place-actions">
                      <PanelButton
                        data-edit-place
                        variant="subtle"
                        size="compact"
                        aria-label={
                          t(locale, 'app.directory.edit') + ' · ' + name + ' ' + (index + 1)
                        }
                        onClick={() => start(place)}
                      >
                        {t(locale, 'app.directory.edit')}
                      </PanelButton>
                      <IconTipTrigger label={t(locale, 'app.directory.deletePlace')}>
                        <PanelButton
                          data-delete-place
                          variant="danger-subtle"
                          size="compact"
                          aria-label={
                            t(locale, 'app.directory.deletePlace') +
                            ' · ' +
                            name +
                            ' ' +
                            (index + 1)
                          }
                          onClick={() => remove(place)}
                        >
                          <JieyuIcon name="Trash2" className={JIEYU_ICON_INLINE} />
                        </PanelButton>
                      </IconTipTrigger>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function PlaceDeletion({
  place,
  index,
  onCancel,
  onConfirm,
}: {
  place: Place;
  index: number;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const locale = useLocale();
  const country =
    getCountryOptions(locale).find((c) => c.value === place.country_code)?.label ??
    place.country_code;
  const point =
    place.latitude !== null && place.longitude !== null
      ? coordinate(place.latitude, 'latitude') + '  ' + coordinate(place.longitude, 'longitude')
      : null;
  const name = [place.description, country, point].filter(Boolean).join(' · ');
  const label = t(locale, 'app.directory.deletePlace');
  return (
    <div
      className="place-records"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing) return;
        e.stopPropagation();
        if (!e.currentTarget.closest(':disabled')) onCancel();
      }}
    >
      <FormDeleteConfirmation
        title={label}
        description={
          index < 0
            ? t(locale, 'app.workspace.loading')
            : tf(locale, 'app.directory.deletePlaceConfirm', { name, index: index + 1 })
        }
        confirm={label}
        blocked={index < 0}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />
    </div>
  );
}
