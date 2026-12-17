import { featureFlags } from '../ai/config/featureFlags';
import { LanguageRemovalReferences, RemovalConfirmation } from './LanguageRemovalReferences';
import { DeleteLanguage, LanguageProfileMenu } from './LanguageDirectoryRowActions';
import { useLanguageDraft } from './useLanguageDraft';
import { LanguageBindings, LanguageSummary } from './LanguageBindings';
import { PanelButton } from '../components/ui/PanelButton';
import { dashboardTitle } from './desktopDashboardDisplay';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { DirectoryInput } from './DirectoryInput';
import { FormDisclosure, useFormErrorCount } from '../components/ui/FormDisclosure';
import { FormActionBar, FormGrid, FormSaveStatus } from '../components/ui/FormLayout';
import { DesktopLanguageChildren } from './DesktopLanguageChildren';
import { DesktopLanguageRegistration } from './DesktopLanguageRegistration';
import { useId, useRef, useState } from 'react';
import { DirectoryFooter } from './DirectoryFooter';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import { FormField } from '../components/ui/FormField';
import { t, tf, useLocale } from '../i18n';
import { ProfileField } from './LanguageProfileField';

const main = [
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
const usage = [
  'domains_json',
  'official_status',
  'countries_official_json',
  'documentation_level',
  'writing_systems_json',
  'notes_json',
];
export function ProfileFields({
  context,
  research = false,
}: {
  context: DirectoryContext;
  research?: boolean;
}) {
  const { language, editing, edit, label } = context;
  const { save, dirty, local, setProfileDirty, childrenDraft, removal } = useLanguageDraft(
    context,
    research,
  );
  const locale = useLocale();
  const formId = useId();
  const profile = useRef<HTMLDivElement>(null);
  const errors = useFormErrorCount(profile);
  const restore = useRef('');
  const [preview, setPreview] = useState<Record<string, string>>({});
  const fields = language.profile?.fields ?? {};
  const keys = research ? usage : main;
  const notes = JSON.parse(fields.notes_json ?? '{}') as Record<string, string>;
  const noteLocale = Object.hasOwn(notes, locale) ? locale : 'und';
  const nameLocale = Object.hasOwn(language.name, locale)
    ? locale
    : Object.hasOwn(language.name, 'und')
      ? 'und'
      : locale;
  const valueFor = (field: string) => {
    if (field === 'abbreviation') return language.profile?.abbreviation ?? '';
    if (field === 'notes_json') return notes[noteLocale] ?? '';
    if (field.endsWith('_json')) return (JSON.parse(fields[field] ?? '[]') as string[]).join('\n');
    return fields[field] ?? '';
  };
  const fieldRow = (field: string, associatedForm?: string) => (
    <ProfileField
      key={field}
      field={field}
      read={research && !editing}
      value={valueFor(field)}
      {...(field === 'glottocode'
        ? {
            validate: (code: string) => {
              const match = context.model.nodes.find(
                (node) => node.id !== language.id && node.glottocode === code,
              );
              return match
                ? tf(locale, 'app.directory.duplicateGlotto', {
                    name: dashboardTitle(match.name, locale),
                  })
                : '';
            },
          }
        : {})}
      {...(associatedForm ? { form: associatedForm } : {})}
    />
  );
  const base = ['abbreviation', 'autonym', 'iso6393', 'glottocode'];
  const classification = main.slice(main.indexOf('language_type'), main.indexOf('language_code'));
  const codes = main.slice(main.indexOf('language_code'));
  if (research && !editing)
    return <dl className="directory-properties">{usage.map((field) => fieldRow(field))}</dl>;
  const form = (
    <form
      id={formId}
      onKeyDownCapture={protectCompositionEnter}
      onSubmit={(e) => {
        e.preventDefault();
        if (!removal.canSubmit((e.nativeEvent as SubmitEvent).submitter, formId)) return;
        const data = new FormData(e.currentTarget);
        const updated: Record<string, string | null> = {};
        for (const key of keys) {
          const value = String(data.get(key) ?? '').trim();
          if (key === 'notes_json') {
            if (value === (notes[noteLocale] ?? '')) continue;
            if (value) notes[noteLocale] = value;
            else delete notes[noteLocale];
            updated[key] = JSON.stringify(notes);
          } else
            updated[key] = key.endsWith('_json')
              ? JSON.stringify(
                  value
                    .split('\n')
                    .map((x) => x.trim())
                    .filter(Boolean),
                )
              : value || null;
        }
        const name = String(data.get('name') ?? '').trim();
        save({
          action: 'profile',
          fields: updated,
          ...(!research
            ? { abbreviation: String(data.get('abbreviation') ?? '').trim() || null }
            : {}),
          ...(!research && name !== label ? { rename: { locale: nameLocale, value: name } } : {}),
        });
      }}
    >
      {research ? (
        <>
          <div className="directory-grid">{usage.map((field) => fieldRow(field))}</div>
          <DirectoryFooter cancel={() => edit('')} title={t(locale, 'app.directory.save')} />
        </>
      ) : (
        <>
          <FormDisclosure title={t(locale, 'app.metadata.basic')} initial>
            <FormGrid>
              <FormField label={t(locale, 'app.directory.name')}>
                <DirectoryInput name="name" defaultValue={label} required pattern=".*\S.*" />
              </FormField>
              {base.map((field) => fieldRow(field))}
            </FormGrid>
          </FormDisclosure>
          <FormDisclosure
            title={t(locale, 'app.info.classification')}
            initial={!featureFlags.desktopProjectInfoLayoutEnabled}
          >
            <FormGrid>{classification.map((field) => fieldRow(field))}</FormGrid>
          </FormDisclosure>
        </>
      )}
    </form>
  );
  if (research) return form;

  const parent = context.model.nodes.find((node) => node.id === language.parentId);
  return (
    <div
      className="directory-language-profile"
      ref={profile}
      onClickCapture={(event) => {
        if (
          context.failure &&
          (event.target as HTMLElement).closest(
            '.variety-tools, .directory-local-entry, .form-inline-actions',
          )
        )
          context.clearFailure();
      }}
      onChange={(event) => {
        const target = event.target;
        context.clearFailure();
        if (
          (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) &&
          target.name
        )
          restore.current = target.name;
        if (
          !(target instanceof HTMLInputElement || target instanceof HTMLSelectElement) ||
          target.form?.id !== formId
        )
          return;
        const data = new FormData(target.form);
        const changed =
          String(data.get('name')).trim() !== label ||
          ['abbreviation', ...main].some((key) => String(data.get(key)).trim() !== valueFor(key));
        setProfileDirty(changed);
        if (['name', 'language_type', 'family', 'subfamily', 'branch'].includes(target.name)) {
          const { name, value } = target;
          setPreview((current) => ({ ...current, [name]: value.trim() }));
        }
      }}
    >
      {parent && (
        <PanelButton
          className="language-parent"
          variant="ghost"
          disabled={dirty}
          onClick={() => context.chooseLanguage(parent.id)}
        >
          ‹ {dashboardTitle(parent.name, locale)}
        </PanelButton>
      )}
      <div className="directory-language-heading">
        <h2>{label}</h2>
        {featureFlags.desktopProjectInfoLayoutEnabled && (
          <div className="info-actions">
            <PanelButton
              variant="ghost"
              disabled={context.model.recordOpen}
              onClick={() => context.edit('register')}
            >
              {t(locale, 'app.directory.add')}
            </PanelButton>
            <LanguageProfileMenu
              name={label}
              disabled={context.model.recordOpen || !!context.language.parentId}
              onAction={() => context.edit('delete/' + context.language.id)}
            />
          </div>
        )}
        <LanguageSummary
          context={featureFlags.desktopProjectInfoLayoutEnabled ? context : local}
          preview={featureFlags.desktopProjectInfoLayoutEnabled ? {} : preview}
        />
      </div>
      {form}
      <DesktopLanguageChildren
        rootName={preview.name?.trim() || label}
        context={local}
        formId={formId}
        {...childrenDraft}
      />
      {!!childrenDraft.removed.length && (
        <LanguageRemovalReferences context={context} preview={removal} />
      )}
      {removal.confirming && (
        <RemovalConfirmation
          formId={formId}
          context={context}
          items={removal.confirming}
          cancel={removal.cancel}
        />
      )}
      <LanguageBindings context={local} adding={!!childrenDraft.drafts.length} />
      <div onKeyDownCapture={protectCompositionEnter}>
        <FormDisclosure title={t(locale, 'app.info.codes')}>
          <FormGrid>{codes.map((field) => fieldRow(field, formId))}</FormGrid>
        </FormDisclosure>
      </div>
      <FormActionBar
        dirty={dirty}
        form={formId}
        cancel={() => {
          const last = childrenDraft.drafts.at(-1);
          const kind = last?.kind === 'vernacular' ? 'local-' + last.parentId : last?.kind;
          edit(
            '',
            kind
              ? `button[name="${CSS.escape(kind)}"]`
              : restore.current
                ? `[name="${CSS.escape(restore.current)}"]`
                : undefined,
          );
        }}
        disabled={context.saving || removal.disabled}
        cancelDisabled={context.saving}
        title={t(locale, 'app.directory.saveLanguage')}
        status={
          <FormSaveStatus
            error={
              context.failure ||
              (errors ? tf(locale, 'app.directory.errors', { count: errors }) : undefined)
            }
            pending={
              childrenDraft.removed.length
                ? tf(locale, 'app.directory.pendingCount', {
                    count: childrenDraft.removed.length,
                  })
                : undefined
            }
            message={
              context.saving ? t(locale, 'app.directory.saving') : t(locale, 'app.directory.stay')
            }
          />
        }
      />
    </div>
  );
}

export function DesktopLanguageDetails(
  props: DirectoryContext & { options: { id: string; path: string }[] },
) {
  if (props.editing.startsWith('delete/')) return <DeleteLanguage context={props} />;
  if (props.editing === 'register')
    return <DesktopLanguageRegistration context={props} options={props.options} />;
  return <ProfileFields context={props} />;
}
