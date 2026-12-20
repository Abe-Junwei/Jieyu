import { DirectoryInput } from './DirectoryInput';
import type { Place } from '../app/desktopProjectReadPageAccess';
import { DirectoryFormGrid } from './DirectoryFooter';
import { RemoveRecord } from './ObservationEditor';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { t, useLocale } from '../i18n';
import { getCountryOptions } from './languageMetadataWorkspace.country';
export function LegacyPlaceFields({
  draft,
  setDraft,
  manual,
  save,
}: {
  draft: Place;
  setDraft: React.Dispatch<React.SetStateAction<Place>>;
  manual: React.RefObject<{ description: boolean; country: boolean }>;
  save: import('./DesktopLanguageDirectory').DirectoryContext['save'];
}) {
  const locale = useLocale();
  const countries = getCountryOptions(locale);
  return (
    <>
      {' '}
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
            required={!draft.country_code && draft.latitude === null && draft.longitude === null}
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
    </>
  );
}
