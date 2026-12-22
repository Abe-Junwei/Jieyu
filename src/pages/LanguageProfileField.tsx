import { TokenField, TokenList } from '../components/ui/TokenField';
import { DirectoryInput } from './DirectoryInput';
import { FormField } from '../components/ui/FormField';
import { t, useLocale } from '../i18n';
import type { DictKey } from '../i18n/dictKeys';

const choices: Record<string, string[]> = {
  scope: ['individual', 'macrolanguage', 'collection', 'special', 'private-use'],
  language_type: ['living', 'historical', 'extinct', 'ancient', 'constructed', 'special'],
  modality: ['spoken', 'signed', 'written', 'mixed'],
  macroarea: ['Africa', 'Eurasia', 'Papunesia', 'Australia', 'North America', 'South America'],
  official_status: ['national', 'regional', 'recognized_minority', 'none'],
  documentation_level: ['undocumented', 'marginally', 'fragmentary', 'fair', 'well_documented'],
  speaker_trend: ['growing', 'stable', 'shrinking', 'unknown'],
  endangerment_level: [
    'safe',
    'vulnerable',
    'definitely_endangered',
    'severely_endangered',
    'critically_endangered',
    'extinct',
  ],
  aes_status: ['not_endangered', 'threatened', 'shifting', 'moribund', 'nearly_extinct', 'extinct'],
  intergenerational_transmission: ['all_ages', 'adults_only', 'elderly_only', 'very_few', 'none'],
};
export function fieldLabel(locale: ReturnType<typeof useLocale>, key: string) {
  // Keep the catalog's stored field names and option values unchanged.
  const labelKey = key
    .replace(/^[A-Z]/, (letter) => letter.toLowerCase())
    .replace(/[ _-]([a-zA-Z])/g, (_, letter: string) => letter.toUpperCase());
  return t(locale, `app.directory.${labelKey}` as DictKey);
}
export function profileDisplayValue(
  locale: ReturnType<typeof useLocale>,
  field: string,
  value: string,
) {
  return choices[field]?.includes(value) ? fieldLabel(locale, value) : value;
}
export function ProfileField({
  field,
  value,
  read = false,
  form,
  validate,
  onTokens,
  owner,
}: {
  field: string;
  value: string;
  read?: boolean;
  form?: string;
  owner?: string;
  onTokens?: () => void;
  validate?: ((value: string) => string) | undefined;
}) {
  const locale = useLocale();
  const options = choices[field];
  const label = fieldLabel(locale, field);
  if (['domains_json', 'countries_official_json', 'writing_systems_json'].includes(field)) {
    const values = JSON.parse(value || '[]') as string[];
    if (read)
      return (
        <div>
          <dt>{label}</dt>
          <dd>{values.length ? <TokenList values={values} /> : '—'}</dd>
        </div>
      );
    return (
      <TokenField
        label={label}
        name={field}
        form={form}
        initial={values.map((text, i) => ({ key: String(i), text }))}
        onValue={() => onTokens?.()}
      />
    );
  }
  if (read)
    return (
      <div>
        <dt>{label}</dt>
        <dd>{value ? profileDisplayValue(locale, field, value) : '—'}</dd>
      </div>
    );
  return (
    <FormField label={label}>
      {options ? (
        <select form={form} name={field} defaultValue={value}>
          <option value="">—</option>
          {options.map((o) => (
            <option key={o} value={o}>
              {fieldLabel(locale, o)}
            </option>
          ))}
        </select>
      ) : field.endsWith('_json') ? (
        <textarea
          form={form}
          name={field}
          defaultValue={value}
          placeholder={field === 'notes_json' ? '' : t(locale, 'app.directory.lines')}
        />
      ) : (
        <DirectoryInput
          data-owner={owner}
          validateValue={validate}
          form={form}
          name={field}
          defaultValue={value}
          pattern={
            field === 'glottocode'
              ? '[a-z]{4}[0-9]{4}'
              : field === 'iso6391'
                ? '[a-z]{2}'
                : ['iso6393', 'iso6392b', 'iso6392t'].includes(field)
                  ? '[a-z]{3}'
                  : undefined
          }
        />
      )}
    </FormField>
  );
}

export const mainProfileFields = [
  'autonym',
  'iso6393',
  'glottocode',
  'language_type',
  'scope',
  'modality',
  'family',
  'subfamily',
  'branch',
  'macroarea',
  'macrolanguage',
  'language_code',
  'canonical_tag',
  'iso6391',
  'iso6392b',
  'iso6392t',
  'wikidata_id',
];
export const researchFields = [
  'domains_json',
  'official_status',
  'countries_official_json',
  'documentation_level',
  'writing_systems_json',
  'notes_json',
];
