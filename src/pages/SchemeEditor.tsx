import { useId, useRef, useState, type ReactNode } from 'react';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { DirectoryInput } from './DirectoryInput';
import { FormGrid, FormActionBar, FormSaveStatus } from '../components/ui/FormLayout';
import { FormDisclosure, useFormErrorCount } from '../components/ui/FormDisclosure';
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
  compact = false,
  removal,
  onDirty,
  failure,
  saving,
  clearFailure,
}: {
  scheme?: ProjectOrthography | undefined;
  label: string;
  existing?: { label: string }[];
  cancel: () => void;
  save: (input: SchemeInput) => void;
  onDirty?: (dirty: boolean) => void;
  compact?: boolean;
  removal?: (dirty: boolean) => ReactNode;
  failure?: string;
  saving?: boolean;
  clearFailure?: () => void;
}) {
  const locale = useLocale();
  const caption = schemeCaption(locale);
  const [dirty, setDirty] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const errors = useFormErrorCount(form);
  const errorId = useId();
  const name = scheme ? dashboardTitle(scheme.name, locale) : '';
  const read = (element: HTMLFormElement) => {
    const data = new FormData(element);
    const get = (key: string) => String(data.get(key) ?? '').trim();
    const fields = Object.fromEntries(
      keys.filter((k) => get(k) !== (scheme?.fields?.[k] ?? '')).map((k) => [k, get(k) || null]),
    );
    const version = scheme && Object.hasOwn(scheme.name, locale) ? locale : 'und';
    return {
      input: { name: { [version]: get('name') }, scriptTag: get('script'), fields },
      changed:
        get('name') !== name ||
        get('script') !== (scheme?.scriptTag ?? '') ||
        Object.keys(fields).length > 0,
    };
  };
  const field = (key: (typeof keys)[number]) => {
    const props = { name: key, defaultValue: scheme?.fields?.[key] ?? '' };
    const long = ['notes', 'variantGroups', 'characters', 'collation'].includes(key);
    const variants = key === 'variantGroups';
    return (
      <FormField
        key={key}
        {...(long ? { span: 'full' as const } : {})}
        label={
          key === 'collation' ? t(locale, 'app.directory.characterOrder') : fieldLabel(locale, key)
        }
        error={
          variants && invalid ? (
            <span id={errorId}>{t(locale, 'app.directory.variantGroupError')}</span>
          ) : undefined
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
        ) : long ? (
          <textarea
            {...props}
            rows={key === 'notes' ? 4 : 2}
            aria-invalid={variants && invalid}
            aria-describedby={variants && invalid ? errorId : undefined}
            onChange={variants ? () => setInvalid(false) : undefined}
          />
        ) : (
          <DirectoryInput {...props} />
        )}
      </FormField>
    );
  };
  return (
    <form
      data-project-close-draft={true}
      ref={form}
      className="scheme-editor"
      onKeyDownCapture={protectCompositionEnter}
      onChange={(event) => {
        clearFailure?.();
        const changed = read(event.currentTarget).changed;
        setDirty(changed);
        onDirty?.(changed);
      }}
      onSubmit={(event) => {
        event.preventDefault();
        const { input, changed } = read(event.currentTarget);
        if (scheme && !changed) return;
        if (input.fields.variantGroups) {
          const groups = input.fields.variantGroups
            .split('\n')
            .map((line) => line.trim().split(/\s+/));
          const characters = groups.flat();
          if (
            groups.some((group) => group.length < 2) ||
            new Set(characters).size !== characters.length
          ) {
            setInvalid(true);
            const target = event.currentTarget.querySelector<HTMLTextAreaElement>(
              'textarea[name=variantGroups]',
            )!;
            const section = target.closest('details')!;
            section.open = true;
            // A closing disclosure can still hide its fields until the next layout.
            requestAnimationFrame(() => {
              if (section.open && target.isConnected) target.focus();
            });
            return;
          }
        }
        save(input);
      }}
    >
      {!scheme && (
        <header className="directory-language-heading">
          <h2>{name || t(locale, 'app.directory.newScheme')}</h2>
          <span className="directory-language-summary">
            {existing ? tf(locale, 'app.creation.schemeHint', { language: label }) : label}
          </span>
        </header>
      )}
      {!!scheme?.references?.length && (
        <p role="note" className="language-binding-hint">
          {tf(locale, 'app.directory.schemeImpact', {
            uses: scheme.references.map((key) => fieldLabel(locale, key)).join(' · '),
          })}
        </p>
      )}
      <FormDisclosure title={t(locale, 'app.metadata.basic')} initial>
        <FormGrid>
          <FormField label={t(locale, 'app.directory.name')}>
            <DirectoryInput
              required
              pattern=".*\S.*"
              name="name"
              autoFocus={!!existing}
              validateValue={(value) =>
                existing?.some((item) => item.label.normalize('NFC') === value.normalize('NFC'))
                  ? t(locale, 'app.creation.schemeDuplicate')
                  : ''
              }
              defaultValue={name}
            />
          </FormField>
          {field('abbreviation')}
          <FormField label={t(locale, 'app.directory.script')}>
            <DirectoryInput
              required
              pattern=".*\S.*"
              name="script"
              defaultValue={scheme?.scriptTag ?? ''}
            />
          </FormField>
          {field('type')}
          {field('font')}
        </FormGrid>
      </FormDisclosure>
      <FormDisclosure title={t(locale, 'app.info.schemeSettings')} initial>
        <FormGrid>
          {field('direction')}
          {field('normalization')}
        </FormGrid>
      </FormDisclosure>
      <FormDisclosure title={t(locale, 'app.directory.schemeCharacters')} initial={!compact}>
        <FormGrid>
          {field('characters')}
          {field('variantGroups')}
          {field('collation')}
        </FormGrid>
      </FormDisclosure>
      <FormDisclosure title={t(locale, 'app.directory.schemeTags')}>
        <FormGrid>
          {field('locale_tag')}
          {field('region_tag')}
          {field('variant_tag')}
        </FormGrid>
      </FormDisclosure>
      <FormDisclosure
        title={t(locale, 'app.directory.notes')}
        initial={!compact && (!!existing || !!scheme?.fields?.notes)}
      >
        <FormGrid>{field('notes')}</FormGrid>
      </FormDisclosure>
      {removal?.(dirty)}
      {(!scheme || dirty) && (
        <FormActionBar
          cancel={cancel}
          disabled={false}
          cancelDisabled={false}
          title={t(locale, existing ? 'app.creation.schemeSave' : 'app.directory.saveScheme')}
          status={
            <FormSaveStatus
              error={
                failure ||
                (errors ? tf(locale, 'app.directory.errors', { count: errors }) : undefined)
              }
              message={
                saving
                  ? t(locale, 'app.directory.saving')
                  : dirty
                    ? t(locale, 'app.directory.stay')
                    : undefined
              }
            />
          }
        />
      )}
    </form>
  );
}
