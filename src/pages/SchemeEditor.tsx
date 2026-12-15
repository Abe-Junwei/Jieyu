import { useState, type ReactNode } from 'react';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { DirectoryInput } from './DirectoryInput';
import { DirectoryFooter } from './DirectoryFooter';
import { fieldLabel } from './LanguageProfileField';
import { FormField } from '../components/ui/FormField';
import { t, tf, useLocale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';
import type { ProjectOrthography } from '../app/desktopProjectReadPageAccess';
const options: Record<string, string[]> = {
  type: ['phonemic', 'phonetic', 'practical', 'historical', 'other'],
  direction: ['ltr', 'rtl', 'ttb', 'btt'],
  normalization: ['NFC', 'NFD', 'NFKC', 'NFKD', 'none'],
};
export const keys = [
  'abbreviation',
  'type',
  'direction',
  'locale_tag',
  'region_tag',
  'variant_tag',
  'characters',
  'variantGroups',
  'normalization',
  'collation',
  'font',
  'notes',
] as const;
export const schemeCaption =
  (locale: ReturnType<typeof useLocale>) => (key: string, value: string) =>
    key === 'normalization' && value !== 'none'
      ? value
      : options[key]?.includes(value)
        ? fieldLabel(locale, value)
        : value;

export type SchemeInput = Pick<ProjectOrthography, 'name' | 'scriptTag' | 'fields'>;
export function SchemeEditor({
  scheme,
  label,
  existing,
  cancel,
  save,
  children,
}: {
  scheme?: ProjectOrthography | undefined;
  label: string;
  existing?: { label: string }[];
  cancel: () => void;
  save: (input: SchemeInput) => void;
  children?: ReactNode;
}) {
  const locale = useLocale();
  const caption = schemeCaption(locale);
  const [invalidVariants, setInvalidVariants] = useState(false);
  const [duplicate, setDuplicate] = useState(false);
  const name = scheme ? dashboardTitle(scheme.name, locale) : '';
  return (
    <form
      onKeyDownCapture={protectCompositionEnter}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const get = (key: string) => String(data.get(key) ?? '').trim();
        const fields = Object.fromEntries(
          keys
            .filter((k) => get(k) !== (scheme?.fields?.[k] ?? ''))
            .map((k) => [k, get(k) || null]),
        );
        const version = scheme && Object.hasOwn(scheme.name, locale) ? locale : 'und';
        const input = { name: { [version]: get('name') }, scriptTag: get('script'), fields };
        if (
          existing?.some((item) => item.label.normalize('NFC') === get('name').normalize('NFC'))
        ) {
          setDuplicate(true);
          e.currentTarget.querySelector('input')?.focus();
          return;
        }
        if (fields.variantGroups) {
          const groups = fields.variantGroups.split('\n').map((line) => line.trim().split(/\s+/));
          const characters = groups.flat();
          if (
            groups.some((group) => group.length < 2) ||
            new Set(characters).size !== characters.length
          ) {
            setInvalidVariants(true);
            e.currentTarget
              .querySelector<HTMLTextAreaElement>('textarea[name="variantGroups"]')
              ?.focus();
            return;
          }
        }
        save(input);
      }}
    >
      <DirectoryFooter
        heading={name || t(locale, 'app.directory.newScheme')}
        cancel={cancel}
        title={t(locale, existing ? 'app.creation.schemeSave' : 'app.directory.saveScheme')}
      />
      <p>{existing ? tf(locale, 'app.creation.schemeHint', { language: label }) : label}</p>
      <div className="directory-grid">
        <FormField
          label={t(locale, 'app.directory.name')}
          error={
            duplicate ? (
              <span role="alert">{t(locale, 'app.creation.schemeDuplicate')}</span>
            ) : undefined
          }
        >
          <DirectoryInput
            required
            pattern=".*\S.*"
            name="name"
            autoFocus={!!existing}
            onChange={() => setDuplicate(false)}
            defaultValue={name}
          />
        </FormField>
        <FormField label={t(locale, 'app.directory.script')}>
          <DirectoryInput
            required
            pattern=".*\S.*"
            name="script"
            defaultValue={scheme?.scriptTag ?? ''}
          />
        </FormField>
        {keys.map((key) => {
          const props = { name: key, defaultValue: scheme?.fields?.[key] ?? '' };
          return (
            <FormField
              key={key}
              error={
                key === 'variantGroups' && invalidVariants ? (
                  <span role="alert">{t(locale, 'app.directory.variantGroupError')}</span>
                ) : undefined
              }
              label={
                key === 'collation'
                  ? t(locale, 'app.directory.characterOrder')
                  : fieldLabel(locale, key)
              }
            >
              {options[key] ? (
                <select {...props}>
                  <option value="">—</option>
                  {options[key].map((v) => (
                    <option key={v} value={v}>
                      {caption(key, v)}
                    </option>
                  ))}
                </select>
              ) : ['notes', 'variantGroups', 'characters', 'collation'].includes(key) ? (
                <textarea
                  {...props}
                  onChange={key === 'variantGroups' ? () => setInvalidVariants(false) : undefined}
                />
              ) : (
                <input {...props} />
              )}
            </FormField>
          );
        })}
      </div>
      {children}
    </form>
  );
}
