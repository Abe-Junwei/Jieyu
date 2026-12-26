import { PlaceFields, type Inputs } from './PlaceFields';
import { parseDms } from './placeCoordinates';
import { DistributionPlaces, PlaceDeletion } from './DistributionPlaces';
import { InfoSummary } from './ProjectInfoDetails';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { DesktopPlaceMap } from './DesktopPlaceMap';
import { useState, useRef } from 'react';
import { usePlaceFocus } from './usePlaceFocus';
import type { Place } from '../app/desktopProjectReadPageAccess';
import { DirectoryFooter } from './DirectoryFooter';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import { t, useLocale } from '../i18n';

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
  const title = (p: Place) => p.description || t(locale, 'app.directory.place');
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
    unchanged ||
    (draft.latitude === null) !== (draft.longitude === null) ||
    (['latitude', 'longitude'] as const).some(
      (axis) => raw[axis] && parseDms(raw[axis], axis) === undefined,
    ) ||
    (!draft.description?.trim() && !draft.country_code && draft.latitude === null);
  const current = !editing && !selected ? (marked[0]?.id ?? '') : selected;
  function cancelDelete() {
    const fromRow = editing === 'removePlace';
    restore.current = { id: draft.id, remove: true };
    edit(fromRow ? '' : 'place');
  }
  return (
    <>
      <div className="info-title place-summary">
        <header>
          <h2>{label}</h2>
        </header>
        <InfoSummary
          rows={[
            [t(locale, 'app.directory.place'), String(places.length)],
            [t(locale, 'app.projectInfo.mapped'), String(marked.length)],
            [t(locale, 'app.projectInfo.unmapped'), String(places.length - marked.length)],
          ]}
        />
      </div>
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
          <DirectoryFooter
            saveDisabled={invalid}
            cancel={() => {
              restore.current = { id: draft.id || null };
              edit('');
            }}
            title={t(locale, 'app.directory.savePlace')}
          />
        </form>
      ) : (
        <DistributionPlaces
          {...{ places, selected: current, start, add, select }}
          create={() => start(empty)}
          remove={(p) => start(p, true)}
        />
      )}
    </>
  );
}
