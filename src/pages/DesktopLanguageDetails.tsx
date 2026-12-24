import { projectLanguagePaths } from './projectLanguagePaths';
import { featureFlags } from '../ai/config/featureFlags';
import { LanguageRemovalReferences, RemovalConfirmation } from './LanguageRemovalReferences';
import { DeleteLanguage } from './LanguageDirectoryRowActions';
import { LanguageSearchAliases, LanguageCustomFields } from './LanguageExtensions';
import { useLanguageDraft } from './useLanguageDraft';
import { LanguageBindings, LanguageSummary } from './LanguageBindings';
import { PanelButton } from '../components/ui/PanelButton';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { DirectoryInput } from './DirectoryInput';
import { FormDisclosure, useFormErrorCount } from '../components/ui/FormDisclosure';
import { FormActionBar, FormGrid, FormSaveStatus } from '../components/ui/FormLayout';
import { DesktopLanguageChildren } from './DesktopLanguageChildren';
import { DesktopLanguageRegistration } from './DesktopLanguageRegistration';
import { useId, useRef, useState } from 'react';
import { DirectoryFooter, DirectoryFormGrid } from './DirectoryFooter';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import { FormField } from '../components/ui/FormField';
import { t, tf, useLocale } from '../i18n';
import {
  ProfileField,
  mainProfileFields as main,
  researchFields as usage,
} from './LanguageProfileField';

export function ProfileFields({
  context,
  research = false,
  inlineForm,
}: {
  context: DirectoryContext;
  research?: boolean;
  inlineForm?: string;
}) {
  const { language, editing, edit, label } = context;
  const [preview, setPreview] = useState<Record<string, string>>({});
  const { save, dirty, local, extensions, setProfileDirty, childrenDraft, removal, display } =
    useLanguageDraft(context, research, preview.name || label);
  const locale = useLocale();
  const formId = useId();
  const profile = useRef<HTMLDivElement>(null);
  const errors = useFormErrorCount(profile);
  const restore = useRef('');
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
    if (field.endsWith('_json')) return fields[field] ?? '[]';
    return fields[field] ?? '';
  };
  const paths = projectLanguagePaths(context.model.nodes, locale);
  const fieldRow = (field: string, associatedForm?: string) => (
    <ProfileField
      key={field}
      field={field}
      onTokens={() => {
        if (inlineForm && !editing) edit('research');
      }}
      read={research && !editing && !inlineForm}
      value={valueFor(field)}
      {...(field === 'glottocode'
        ? {
            owner: language.id,
            validate: (code: string) => {
              const match = context.model.nodes.find(
                (node) => node.id !== language.id && node.glottocode === code,
              );
              return match
                ? tf(locale, 'app.directory.duplicateGlotto', {
                    name: paths.get(match.id)!.path,
                  })
                : '';
            },
          }
        : {})}
      {...(associatedForm ? { form: associatedForm } : {})}
    />
  );
  if (research && !editing && !inlineForm)
    return (
      <dl className="form-grid directory-properties">{usage.map((field) => fieldRow(field))}</dl>
    );
  const form = (
    <form
      data-project-close-draft={research || !childrenDraft.removed.length}
      className={research ? 'research-form' : undefined}
      id={inlineForm ?? formId}
      onChange={
        inlineForm
          ? () => {
              if (!editing) edit('research');
            }
          : undefined
      }
      onKeyDownCapture={protectCompositionEnter}
      onSubmit={(e) => {
        e.preventDefault();
        if (inlineForm && editing !== 'research') return;
        if (!removal.canSubmit((e.nativeEvent as SubmitEvent).submitter, formId)) return;
        const data = new FormData(e.currentTarget);
        const updated: Record<string, string | null> = {};
        for (const key of keys) {
          const raw = String(data.get(key) ?? '');
          if (raw === valueFor(key)) continue;
          const value = raw.trim();
          if (key === 'notes_json') {
            if (value === (notes[noteLocale] ?? '')) continue;
            if (value) notes[noteLocale] = value;
            else delete notes[noteLocale];
            updated[key] = JSON.stringify(notes);
          } else updated[key] = value || null;
        }
        const name = String(data.get('name') ?? '').trim();
        save({
          action: 'profile',
          fields: updated,
          ...(!research && String(data.get('abbreviation') ?? '') !== valueFor('abbreviation')
            ? { abbreviation: String(data.get('abbreviation') ?? '').trim() || null }
            : {}),
          ...(!research && name !== label ? { rename: { locale: nameLocale, value: name } } : {}),
        });
      }}
    >
      {research ? (
        <>
          <DirectoryFormGrid>{usage.map((field) => fieldRow(field))}</DirectoryFormGrid>
          {!inlineForm && (
            <DirectoryFooter cancel={() => edit('')} title={t(locale, 'app.directory.save')} />
          )}
        </>
      ) : (
        <>
          <FormDisclosure title={t(locale, 'app.metadata.basic')} initial>
            <FormGrid>
              <FormField
                label={t(locale, display ? 'app.directory.registeredName' : 'app.directory.name')}
              >
                <DirectoryInput name="name" defaultValue={label} required pattern=".*\S.*" />
              </FormField>
              {fieldRow('abbreviation')}
              {!display && <LanguageSearchAliases {...extensions} />}
              {['autonym', 'iso6393', 'glottocode'].map((field) => fieldRow(field))}
              {display && (
                <>
                  <FormField label={t(locale, 'app.directory.displayName')}>
                    <DirectoryInput
                      name="displayName"
                      required
                      value={display.value}
                      validateValue={display.validate}
                      onChange={(event) => display.edit(event.currentTarget.value)}
                    />
                  </FormField>
                  <LanguageSearchAliases {...extensions} />
                </>
              )}
            </FormGrid>
          </FormDisclosure>
          <input type="hidden" value={extensions.version} />
          <FormDisclosure
            title={t(locale, 'app.info.classification')}
            initial={!featureFlags.desktopProjectInfoLayoutEnabled}
          >
            <FormGrid>
              {main
                .slice(main.indexOf('language_type'), main.indexOf('language_code'))
                .map((field) => fieldRow(field))}
            </FormGrid>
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
          target.form?.id !== formId ||
          target.name === 'displayName'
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
          ‹ {paths.get(parent.id)!.path}
        </PanelButton>
      )}
      <div className="directory-language-heading">
        <h2>{paths.get(language.id)?.label ?? label}</h2>
        {featureFlags.desktopProjectInfoLayoutEnabled && (
          <div className="info-actions">
            <PanelButton
              variant="subtle"
              icon="Plus"
              disabled={context.model.recordOpen}
              onClick={() => context.edit('register')}
            >
              {t(locale, 'app.directory.add')}
            </PanelButton>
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
          <FormGrid>
            {main.slice(main.indexOf('language_code')).map((field) => fieldRow(field, formId))}
          </FormGrid>
        </FormDisclosure>
      </div>
      <LanguageCustomFields context={local} draft={extensions} />
      {featureFlags.desktopProjectInfoLayoutEnabled && !context.language.parentId && (
        <PanelButton
          className="detail-end-action"
          variant="danger-subtle"
          aria-label={tf(locale, 'app.directory.deleteLanguage', {
            name: paths.get(language.id)?.path ?? label,
          })}
          data-delete-language
          disabled={context.model.recordOpen}
          onClick={() => context.edit('delete/' + context.language.id)}
        >
          {t(locale, 'app.directory.confirmDeleteLanguage')}
        </PanelButton>
      )}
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

export function DesktopLanguageDetails(props: DirectoryContext) {
  if (props.editing.startsWith('delete/')) return <DeleteLanguage context={props} />;
  if (props.editing === 'register') return <DesktopLanguageRegistration context={props} />;
  return <ProfileFields context={props} />;
}
