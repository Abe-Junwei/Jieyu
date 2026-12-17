import { DistributionPlaces } from './DistributionPlaces';
import { InfoSummary } from './ProjectInfoDetails';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { DirectoryInput } from './DirectoryInput';
import { DesktopPlaceMap } from './DesktopPlaceMap';
import { useState, useRef, useEffect } from 'react';
import type { Place } from '../app/desktopProjectReadPageAccess';
import { DirectoryFooter, DirectoryFormGrid } from './DirectoryFooter';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import { RemoveRecord } from './ObservationEditor';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { t, tf, useLocale } from '../i18n';
import { getCountryOptions } from './languageMetadataWorkspace.country';
import { featureFlags } from '../ai/config/featureFlags';

const noPlaces: Place[] = [];
const empty: Place = {
  id: '',
  latitude: null,
  longitude: null,
  description: null,
  country_code: null,
};
export function DesktopDistribution({
  host,
  sessionId,
  language,
  label,
  editing,
  edit,
  save,
}: DirectoryContext) {
  const locale = useLocale();
  const modern = featureFlags.desktopProjectInfoLayoutEnabled;
  const online = featureFlags.desktopDistributionOnlineEnabled;
  const countries = getCountryOptions(locale);
  const places = language.profile?.places ?? noPlaces;
  const [draft, setDraft] = useState(empty);
  const [resolving, setResolving] = useState(false);
  const [selected, select] = useState('');
  const manual = useRef({ description: false, country: false });
  const restore = useRef<string | null | undefined>(undefined);
  const add = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (editing || restore.current === undefined) return;
    const target =
      places.find((p) => p.id === restore.current) ??
      (restore.current === '' ? places.at(-1) : undefined);
    restore.current = undefined;
    if (target) {
      const group = document.getElementById('place-' + target.id)?.closest('details');
      if (group) group.open = true;
      select(target.id);
      document
        .getElementById('place-' + target.id)
        ?.querySelector<HTMLButtonElement>('button:last-child')
        ?.focus();
    } else add.current?.focus();
  }, [editing, places]);
  const start = (place: Place) => {
    manual.current = { description: false, country: false };
    restore.current = place.id || null;
    setDraft(place);
    select(place.id);
    edit('place');
  };
  const marked = places.filter((p) => p.latitude !== null);
  const title = (p: Place) =>
    (modern && p.description) ||
    [countries.find((c) => c.value === p.country_code)?.label ?? p.country_code, p.description]
      .filter(Boolean)
      .join(' · ') ||
    t(locale, 'app.directory.place');
  const rows =
    !modern &&
    places.map((p, index) => (
      <div
        key={p.id}
        id={'place-' + p.id}
        tabIndex={-1}
        className="directory-row directory-place-row"
        aria-current={p.id === selected}
      >
        <span className="directory-pin" data-empty={p.latitude === null}>
          {index + 1}
        </span>
        <strong className="directory-place">{title(p)}</strong>
        <p className="directory-place-coordinates">
          {p.latitude === null
            ? t(locale, 'app.directory.missing')
            : [p.latitude, p.longitude].join(', ')}
        </p>
        <div className="directory-place-actions">
          {online && p.latitude !== null && (
            <PanelButton
              variant="ghost"
              size="compact"
              aria-label={t(locale, 'app.directory.locate') + ' · ' + title(p) + ' ' + (index + 1)}
              onClick={() => {
                select(p.id);
                requestAnimationFrame(() => {
                  (
                    document.getElementById('map-place-' + p.id) ??
                    document.getElementById('place-' + p.id)
                  )?.focus();
                });
              }}
            >
              {t(locale, 'app.directory.locate')}
            </PanelButton>
          )}
          <PanelButton
            variant="ghost"
            size="compact"
            aria-label={t(locale, 'app.directory.edit') + ' · ' + title(p) + ' ' + (index + 1)}
            onClick={() => start(p)}
          >
            {t(locale, 'app.directory.edit')}
          </PanelButton>
        </div>
      </div>
    ));
  return (
    <>
      <div className={modern && !editing ? 'info-title' : 'distribution-heading'}>
        <header>
          <h2>
            {editing
              ? t(locale, draft.id ? 'app.directory.editPlace' : 'app.directory.addPlace')
              : modern
                ? label
                : t(locale, 'app.directory.distribution')}
          </h2>
          {!editing && (
            <PanelButton variant="ghost" ref={add} onClick={() => start(empty)}>
              {t(locale, 'app.directory.addPlace')}
            </PanelButton>
          )}
        </header>
        {!editing &&
          (modern ? (
            <InfoSummary
              rows={[
                [t(locale, 'app.directory.place'), String(places.length)],
                [t(locale, 'app.projectInfo.mapped'), String(marked.length)],
                [t(locale, 'app.projectInfo.unmapped'), String(places.length - marked.length)],
              ]}
            />
          ) : (
            <div className="directory-locale">
              <h3>{label}</h3>
              <span>·</span>
              <span>
                {tf(locale, 'app.directory.count', { total: places.length, marked: marked.length })}
              </span>
            </div>
          ))}
      </div>
      {online && (
        <DesktopPlaceMap
          describe={title}
          host={host}
          sessionId={sessionId}
          languageId={language.id}
          places={places}
          draft={editing ? draft : null}
          selected={selected}
          select={(id) => {
            select(id);
            if (id && !editing) {
              const row = document.getElementById('place-' + id);
              const group = row?.closest('details');
              if (group) group.open = true;
              row?.focus();
            }
          }}
          change={(values, picking) => {
            if (!editing) return start({ ...empty, ...values });
            if (values.description !== undefined)
              manual.current = { description: false, country: false };
            const { description, country } = manual.current;
            setDraft((p) => ({
              ...p,
              ...(picking && !description && { description: null }),
              ...(picking && !country && { country_code: null }),
              ...values,
            }));
          }}
          setResolving={setResolving}
          resolvePoint={(point, id, name, country) => {
            const keep = manual.current;
            setDraft((p) =>
              p.latitude === point.latitude && p.longitude === point.longitude && p.id === id
                ? {
                    ...p,
                    description: keep.description ? p.description : name,
                    country_code: keep.country ? p.country_code : country,
                  }
                : p,
            );
          }}
        />
      )}
      {editing ? (
        <form
          className="distribution-place-form"
          onKeyDownCapture={protectCompositionEnter}
          onSubmit={(e) => {
            e.preventDefault();
            if (resolving) return;
            restore.current = draft.id;
            save({
              action: 'place',
              value: { ...draft, description: draft.description?.trim() || null },
            });
          }}
        >
          <DirectoryFormGrid>
            <FormField label={t(locale, 'app.directory.country')}>
              <select
                value={draft.country_code ?? ''}
                onChange={(e) => {
                  manual.current.country = true;
                  setDraft((p) => ({ ...p, country_code: e.target.value || null }));
                }}
              >
                <option value="">—</option>
                {countries.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label={t(locale, 'app.directory.description')}>
              <DirectoryInput
                pattern={
                  !draft.country_code && draft.latitude === null && draft.longitude === null
                    ? '.*\\S.*'
                    : undefined
                }
                value={draft.description ?? ''}
                onChange={(e) => {
                  manual.current.description = true;
                  setDraft((p) => ({ ...p, description: e.target.value }));
                }}
                required={
                  !draft.country_code && draft.latitude === null && draft.longitude === null
                }
              />
            </FormField>
            {(['latitude', 'longitude'] as const).map((k) => {
              const limit = k === 'latitude' ? 90 : 180;
              return (
                <FormField key={k} label={t(locale, `app.directory.${k}`)}>
                  <DirectoryInput
                    type="number"
                    step="any"
                    min={-limit}
                    max={limit}
                    required={draft[k === 'latitude' ? 'longitude' : 'latitude'] !== null}
                    value={draft[k] ?? ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        [k]: e.target.value === '' ? null : e.target.valueAsNumber,
                      })
                    }
                  />
                </FormField>
              );
            })}
          </DirectoryFormGrid>
          <div className="directory-row">
            {t(locale, 'app.directory.coords')}
            <PanelButton
              variant="ghost"
              onClick={() => setDraft({ ...draft, latitude: null, longitude: null })}
            >
              {t(locale, 'app.directory.clear')}
            </PanelButton>
          </div>
          {draft.id && (
            <RemoveRecord remove={() => save({ action: 'removePlace', recordId: draft.id })} />
          )}
          <DirectoryFooter
            saveDisabled={resolving}
            cancel={() => {
              restore.current = draft.id || null;
              edit('');
            }}
            title={t(locale, 'app.directory.savePlace')}
          />
        </form>
      ) : (
        <>{modern ? <DistributionPlaces {...{ places, selected, start }} /> : rows}</>
      )}
    </>
  );
}
