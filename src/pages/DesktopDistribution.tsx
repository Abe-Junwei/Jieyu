import { PlaceFields, type Inputs } from './PlaceFields';
import { parseDms } from './placeCoordinates';
import { LegacyPlaceFields } from './LegacyPlaceFields';
import { DistributionPlaces, PlaceDeletion } from './DistributionPlaces';
import { InfoSummary } from './ProjectInfoDetails';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { DesktopPlaceMap } from './DesktopPlaceMap';
import { useState, useRef } from 'react';
import { usePlaceFocus } from './usePlaceFocus';
import type { Place } from '../app/desktopProjectReadPageAccess';
import { DirectoryFooter } from './DirectoryFooter';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import { PanelButton } from '../components/ui/PanelButton';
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
  const origin = useRef(empty);
  const [raw, setRaw] = useState<Inputs>({});
  const [resolving, setResolving] = useState(false);
  const [selected, select] = useState('');
  const manual = useRef({ description: false, country: false });
  const { add, restore } = usePlaceFocus(editing, places, select);
  const deleting = editing === 'removePlace' || editing === 'removeEditedPlace';
  const start = (place: Place, remove = false) => {
    manual.current = { description: false, country: false };
    restore.current = { id: place.id || null, remove };
    setRaw({});
    origin.current = place;
    setDraft(place);
    select(place.id);
    edit(remove ? 'removePlace' : 'place');
  };
  const marked = places.filter((p) => p.latitude !== null);
  const title = (p: Place) =>
    (modern && p.description) ||
    [countries.find((c) => c.value === p.country_code)?.label ?? p.country_code, p.description]
      .filter(Boolean)
      .join(' · ') ||
    t(locale, 'app.directory.place');
  const index = places.findIndex((p) => p.id === draft.id);
  const saved = places[index];
  const unchanged =
    saved &&
    saved.latitude === draft.latitude &&
    saved.longitude === draft.longitude &&
    saved.country_code === draft.country_code &&
    (saved.description ?? '') === (draft.description ?? '').trim();
  const invalid =
    resolving ||
    (modern &&
      (unchanged ||
        (draft.latitude === null) !== (draft.longitude === null) ||
        (['latitude', 'longitude'] as const).some(
          (axis) => raw[axis] && parseDms(raw[axis], axis) === undefined,
        ) ||
        (!draft.description?.trim() && !draft.country_code && draft.latitude === null)));
  const current = modern && !editing && !selected ? (marked[0]?.id ?? '') : selected;
  function cancelDelete() {
    const fromRow = editing === 'removePlace';
    restore.current = { id: draft.id, remove: true };
    edit(fromRow ? '' : 'place');
  }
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
              variant="subtle"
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
            variant="subtle"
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
      <div className={modern ? 'info-title place-summary' : 'distribution-heading'}>
        <header>
          <h2>
            {editing && !modern
              ? t(locale, draft.id ? 'app.directory.editPlace' : 'app.directory.addPlace')
              : modern
                ? label
                : t(locale, 'app.directory.distribution')}
          </h2>
          {!modern && !editing && (
            <PanelButton variant="ghost" ref={add} onClick={() => start(empty)}>
              {t(locale, 'app.directory.addPlace')}
            </PanelButton>
          )}
        </header>
        {(modern || !editing) &&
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
        <div inert={deleting}>
          <DesktopPlaceMap
            paused={deleting}
            describe={title}
            host={host}
            sessionId={sessionId}
            languageId={language.id}
            places={places}
            draft={deleting ? (saved ?? null) : editing ? draft : null}
            selected={deleting ? draft.id : current}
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
              setRaw({});
              if (!editing) return start({ ...empty, ...values });
              origin.current = { ...draft, ...values };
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
        </div>
      )}
      {deleting ? (
        <PlaceDeletion
          place={saved ?? draft}
          index={index}
          onCancel={cancelDelete}
          onConfirm={() => {
            restore.current = { id: places[index + 1]?.id ?? places[index - 1]?.id ?? null };
            save({ action: 'removePlace', recordId: draft.id });
          }}
        />
      ) : editing ? (
        <form
          data-project-close-draft={true}
          aria-busy={resolving}
          className="distribution-place-form"
          onKeyDownCapture={protectCompositionEnter}
          onSubmit={(e) => {
            e.preventDefault();
            if (invalid) return;
            restore.current = { id: draft.id };
            save({
              action: 'place',
              value: { ...draft, description: draft.description?.trim() || null },
            });
          }}
        >
          {modern ? (
            <PlaceFields
              origin={origin.current}
              draft={draft}
              raw={raw}
              remove={() => edit('removeEditedPlace')}
              update={(values, inputs) => {
                if (inputs) setRaw(inputs);
                if ('description' in values) manual.current.description = true;
                if ('country_code' in values) manual.current.country = true;
                setDraft((p) => ({ ...p, ...values }));
              }}
            />
          ) : (
            <LegacyPlaceFields {...{ draft, setDraft, manual, save }} />
          )}
          <DirectoryFooter
            saveDisabled={invalid}
            cancel={() => {
              restore.current = { id: draft.id || null };
              edit('');
            }}
            title={t(locale, 'app.directory.savePlace')}
          />
        </form>
      ) : modern ? (
        <DistributionPlaces
          {...{ places, selected: current, start, add, select }}
          create={() => start(empty)}
          remove={(p) => start(p, true)}
        />
      ) : (
        rows
      )}
    </>
  );
}
