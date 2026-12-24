import { TranscriptLanguageFields } from './TranscriptLanguageFields';
import { MaterialFields } from './MaterialFields';
import { LanguageDraftConflict } from '../components/desktop/DesktopCreationLanguageRegistration';
import { uniqueLanguages } from '../components/desktop/LanguageIdentityChoice';
import { SaveOutcomeToast } from '../components/desktop/SaveOutcomeToast';
import { featureFlags } from '../ai/config/featureFlags';
import { DesktopCustomFields } from '../components/desktop/DesktopCustomFields';
import { FormField } from '../components/ui/FormField';
import { DesktopCreationLanguageField } from '../components/desktop/DesktopCreationLanguageField';
import { lowestObjectMembers } from './desktopMetadataDraft';
import { PanelButton } from '../components/ui/PanelButton';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { MetadataKind, OverviewManuscript } from '../app/desktopProjectReadPageAccess';
import type { CreationRole } from './desktopProjectCreationDraft';
import type { useDesktopMetadataController } from './useDesktopMetadataController';
import { dashboardTitle, dashboardRecording } from './desktopDashboardDisplay';
import { t, tf, type Locale } from '../i18n';

export function desktopMetadataSections({
  model,
  host,
  sessionId,
  kind,
  page,
  locale,
  onLocation,
  onRegister,
}: {
  model: ReturnType<typeof useDesktopMetadataController>;
  host: DesktopReadHost;
  sessionId: string;
  kind: MetadataKind;
  page: boolean;
  locale: Locale;
  onLocation: () => void;
  onRegister: (role: CreationRole) => void;
}) {
  const disabled = model.busy || model.unknown || model.conflict !== null;
  const nameError =
    model.validationAttempt > 0 && !model.name.trim()
      ? t(locale, 'app.metadata.nameRequired')
      : model.nameError;
  const missingName = !!nameError;
  const grouped = kind === 'manuscript' && featureFlags.desktopFieldworkPanelsEnabled;
  const description = (
    <FormField label={t(locale, 'app.metadata.description')} htmlFor="metadata-description">
      <textarea
        id="metadata-description"
        rows={2}
        disabled={disabled}
        value={model.description}
        onChange={(event) => model.setDescription(event.target.value)}
      />
    </FormField>
  );
  const material = kind === 'manuscript' && grouped && model.snapshot && (
    <MaterialFields
      host={host}
      sessionId={sessionId}
      disabled={disabled}
      target={{ kind, id: model.snapshot.id }}
      revision={model.snapshot.revision}
      generation={model.snapshot.lifecycleGeneration!}
      initial={model.snapshot.relations}
      refreshSource={model.refreshSource}
      edit={model.material}
      onPending={model.setPendingPeople}
      change={model.setMaterial}
    />
  );
  const basic = (
    <>
      <FormField
        label={t(locale, 'app.metadata.name')}
        htmlFor="metadata-name"
        error={
          missingName ? (
            <span id="metadata-name-error" role="alert">
              {nameError}
            </span>
          ) : undefined
        }
      >
        <input
          autoFocus
          aria-invalid={missingName}
          aria-describedby={missingName ? 'metadata-name-error' : undefined}
          id="metadata-name"
          value={model.name}
          disabled={disabled}
          onChange={(event) => model.setName(event.target.value)}
        />
      </FormField>
      {page && description}
      {kind === 'project' && (
        <FormField label={t(locale, 'app.dashboard.location')} htmlFor="metadata-location">
          <div className="creation-location">
            <input id="metadata-location" readOnly value={model.location} />
            <PanelButton
              variant="subtle"
              size="compact"
              data-metadata-return="location"
              onClick={onLocation}
            >
              {t(locale, 'app.dashboard.path')}
            </PanelButton>
          </div>
        </FormField>
      )}
    </>
  );
  const languages =
    kind === 'manuscript' ? (
      <TranscriptLanguageFields
        allowed={model.allowedLanguages}
        lists={model.lists}
        change={model.setLists}
        disabled={disabled}
        validate={model.validationAttempt > 0}
        directory={{ nodes: model.nodes, displays: model.displays ?? [] }}
      />
    ) : (
      <>
        <LanguageDraftConflict
          lists={model.lists}
          onChange={model.setLists}
          catalog={model.catalog}
          disabled={disabled}
          fields={{
            host,
            sessionId,
            definitions: model.languageDefinitions.filter((item) => item.required),
          }}
        />
        {(['object', 'working'] as const).map((role) => (
          <div key={role} data-metadata-role={role}>
            <DesktopCreationLanguageField
              multipleSelection
              host={host}
              error={
                model.validationAttempt > 0 && !model.lists[role].length
                  ? t(locale, `app.metadata.${role}Required`)
                  : undefined
              }
              label={t(locale, `app.creation.${role}`)}
              selected={model.lists[role]}
              local={uniqueLanguages([
                ...model.catalog,
                ...[...model.lists.object, ...model.lists.working].map((row) => row.language),
              ])}
              fields={{
                host,
                sessionId,
                definitions: model.languageDefinitions.filter((item) => item.required),
              }}
              disabled={disabled}
              onChange={(next) =>
                model.setLists((previous) => ({
                  ...previous,
                  [role]:
                    role === 'object'
                      ? lowestObjectMembers(next, model.nodes, model.catalog)
                      : next,
                }))
              }
              onRegister={() => onRegister(role)}
            />
          </div>
        ))}
      </>
    );
  const custom = (
    <DesktopCustomFields
      inlineErrors
      host={host}
      sessionId={sessionId}
      definitions={model.definitions}
      values={model.fieldValues}
      onChange={model.setFieldValues}
      disabled={disabled}
      validationAttempt={model.validationAttempt}
    />
  );
  const feedback = (
    <>
      {model.busy && model.snapshot === null && (
        <p role="status">{t(locale, 'app.workspace.loading')}</p>
      )}
      {model.failed && (
        <>
          <div className="metadata-source" role="alert">
            <span>{t(locale, 'app.workspace.loadFailed')}</span>
            <PanelButton
              variant="subtle"
              size="compact"
              icon="RotateCcw"
              onClick={() => void model.load()}
            >
              {t(locale, 'app.dashboard.retry')}
            </PanelButton>
          </div>
        </>
      )}
      {model.snapshot && (
        <>
          {model.unknown && <SaveOutcomeToast />}
          {model.conflict && (
            <div className="creation-languages" role="alert">
              <p>{t(locale, 'app.metadata.conflict')}</p>
              <p>{dashboardTitle(model.conflict.title, locale)}</p>
              {(['object', 'working'] as const).map((role) => (
                <p key={role}>
                  {t(locale, `app.creation.${role}`)}：
                  {model.conflict?.[`${role}Languages`]
                    .map(
                      (entry) =>
                        model.catalog.find((language) => language.draftId === entry.languageId)
                          ?.label ?? entry.languageId,
                    )
                    .join('、')}
                </p>
              ))}
              <PanelButton variant="subtle" size="compact" onClick={model.useLatest}>
                {t(locale, 'app.metadata.latest')}
              </PanelButton>
            </div>
          )}
        </>
      )}
      {model.errorText && (
        <p className="panel-form-error" role="alert">
          {model.errorText}
        </p>
      )}
    </>
  );
  return { basic, languages, custom, feedback, grouped, material, description };
}

export function TranscriptSource({
  model,
  locale,
  manuscript,
  kind,
  onSource,
  sourceButton,
  setSourceIntent,
}: {
  model: ReturnType<typeof useDesktopMetadataController>;
  locale: Locale;
  manuscript: OverviewManuscript | undefined;
  kind: MetadataKind;
  onSource: ((id: string) => void) | undefined;
  sourceButton: React.Ref<HTMLButtonElement>;
  setSourceIntent: (id: string) => void;
}) {
  if (kind !== 'manuscript' || !model.snapshot) return null;
  return (
    <>
      {onSource && model.snapshot.source && (
        <div className="creation-languages">
          <span className="dialog-field-label">{t(locale, 'app.metadata.source')}</span>
          <div className="metadata-source">
            <span>{model.snapshot.source.displayName}</span>
            <PanelButton
              variant="subtle"
              size="compact"
              ref={sourceButton}
              disabled={model.busy || model.unknown}
              onClick={() => {
                const target = model.snapshot!.source!.assetId;
                if (!model.dirty) onSource(target);
                else {
                  setSourceIntent(target);
                  model.close();
                }
              }}
            >
              {t(locale, 'app.metadata.viewSource')}
            </PanelButton>
          </div>
        </div>
      )}
      {!onSource && kind === 'manuscript' && (
        <>
          <p className="creation-hint">{t(locale, 'app.metadata.independent')}</p>
          {manuscript && (
            <div className="creation-languages">
              <span className="dialog-field-label">{t(locale, 'app.metadata.recording')}</span>
              <p>{dashboardRecording(manuscript, locale)}</p>
            </div>
          )}
        </>
      )}
    </>
  );
}

export function CreationStamp({ value, locale }: { value: string | undefined; locale: Locale }) {
  const time = Date.parse(value ?? '');
  if (!Number.isFinite(time)) {
    return (
      <span className="metadata-stamp">
        {tf(locale, 'app.metadata.created', {
          date: t(locale, 'app.metadata.unknownDate'),
        })}
      </span>
    );
  }
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(time);
  return (
    <time className="metadata-stamp" dateTime={value}>
      {tf(locale, 'app.metadata.created', { date })}
    </time>
  );
}
