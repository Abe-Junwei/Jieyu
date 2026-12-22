import type { CreationCatalogLanguage as Language } from '../../desktop/creationCatalogTypes';
import { languagePaths } from '../../desktop/languagePaths';
import { t, tf, useLocale } from '../../i18n';
import { FormField } from '../ui/FormField';

export function uniqueLanguages(rows: Language[]) {
  return [...new Map(rows.map((row) => [row.draftId, row])).values()];
}

export function creationLabels(rows: Language[]) {
  return languagePaths(
    uniqueLanguages(rows).map((row) => ({
      id: row.draftId,
      label: row.label,
      iso6393: row.iso6393,
      glottocode: row.definition.glottocode ?? null,
    })),
  );
}

export function identityMatches(rows: Language[], name: string, iso: string, glotto: string) {
  const normalized = name.trim().normalize();
  const occupied = glotto && rows.find((row) => row.definition.glottocode === glotto);
  const matches = occupied
    ? [occupied]
    : rows.filter(
        (row) =>
          (iso && row.iso6393 === iso) ||
          (normalized &&
            [row.label, ...Object.values(row.definition.name)].some(
              (label) => label.trim().normalize() === normalized,
            )),
      );
  return { occupied, matches };
}

export function LanguageIdentityChoice({
  conflict,
  reuse,
  onReuse,
}: {
  conflict: ReturnType<typeof identityMatches>;
  reuse: string;
  onReuse: (id: string) => void;
}) {
  const locale = useLocale();
  const { matches, occupied } = conflict;
  if (!matches.length) return null;
  const labels = creationLabels(matches);
  return (
    <div>
      <p role="status" className={occupied ? 'language-code-occupied' : undefined}>
        {occupied
          ? tf(locale, 'app.creation.glottoOccupied', { name: occupied.label })
          : t(locale, 'app.directory.nameConflict')}
      </p>
      <FormField label={t(locale, 'app.directory.select')}>
        <select className="select-caret" value={reuse} onChange={(e) => onReuse(e.target.value)}>
          <option value="">{t(locale, 'app.creation.newIdentity')}</option>
          {matches.map((row) => (
            <option key={row.draftId} value={row.draftId}>
              {tf(locale, 'app.creation.reuseIdentity', { name: labels.get(row.draftId)!.path })}
            </option>
          ))}
        </select>
      </FormField>
    </div>
  );
}

// A reference label may include a display-only path. Preserve source metadata
// unless the user actually edits the definition.
export function newLanguageDefinition(
  source: Language | undefined,
  label: string,
  code: string,
  glotto: string,
  fields: Record<string, unknown>,
): Language['definition'] {
  const definition: Language['definition'] =
    source && source.label === label && (source.iso6393 ?? '') === code
      ? { ...source.definition }
      : { name: { und: label }, sourceType: 'user-custom', ...(code ? { iso6393: code } : {}) };
  if (glotto) definition.glottocode = glotto;
  else delete definition.glottocode;
  if (!code && !glotto) definition.sourceType = 'user-custom';
  if (Object.keys(fields).length) definition.fieldValues = fields;
  else delete definition.fieldValues;
  return definition;
}
