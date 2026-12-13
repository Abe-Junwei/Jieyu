import { featureFlags } from '../ai/config/featureFlags';
import { DesktopCustomFields } from '../components/desktop/DesktopCustomFields';
import { FormField } from '../components/ui/FormField';
import { DesktopCreationLanguageField } from '../components/desktop/DesktopCreationLanguageField';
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
  const blockedVarieties = [
    ...new Set(
      model.varietyUses.filter((item) => item.replacement === null).map((item) => item.name),
    ),
  ].join('、');
  const basic = (
    <>
      <FormField label={t(locale, 'app.metadata.name')} htmlFor="metadata-name">
        <input
          autoFocus
          aria-invalid={model.validationAttempt > 0 && !model.name.trim()}
          id="metadata-name"
          value={model.name}
          disabled={disabled}
          onChange={(event) => model.setName(event.target.value)}
        />
      </FormField>
      {(page || (kind === 'manuscript' && featureFlags.desktopFieldworkPanelsEnabled)) && (
        <FormField label={t(locale, 'app.metadata.description')} htmlFor="metadata-description">
          <textarea
            id="metadata-description"
            rows={2}
            disabled={disabled}
            value={model.description}
            onChange={(event) => model.setDescription(event.target.value)}
          />
        </FormField>
      )}
      {kind === 'project' && (
        <FormField label={t(locale, 'app.dashboard.location')} htmlFor="metadata-location">
          <div className="creation-location">
            <input id="metadata-location" readOnly value={model.location} />
            <PanelButton data-metadata-return="location" onClick={onLocation}>
              {t(locale, 'app.dashboard.path')}
            </PanelButton>
          </div>
        </FormField>
      )}
    </>
  );
  const languages = (
    <>
      {(['object', 'working'] as const).map((role) => (
        <div key={role} data-metadata-role={role}>
          <DesktopCreationLanguageField
            withVarieties={kind === 'project'}
            onRenameVariety={
              kind === 'project' && featureFlags.desktopLayerRecordsEnabled
                ? (languageId, list, from, to) =>
                    model.renameVariety(role, languageId, list, from, to)
                : undefined
            }
            host={host}
            invalid={model.validationAttempt > 0 && model.lists[role].length === 0}
            label={t(locale, `app.creation.${role}`)}
            selected={model.lists[role]}
            local={model.catalog}
            disabled={disabled}
            onChange={(next) => model.setLists((previous) => ({ ...previous, [role]: next }))}
            onRegister={() => onRegister(role)}
          />
        </div>
      ))}
      {model.varietyUses.length ? (
        <div>
          {blockedVarieties && (
            <p className="panel-form-error" role="alert">
              {t(locale, 'app.metadata.varietyInUse')}
            </p>
          )}
          <ul>
            {model.varietyUses.map((item) => (
              <li key={JSON.stringify([item.id, item.name, item.replacement])}>
                {item.replacement === null
                  ? item.name
                  : tf(locale, 'app.metadata.varietyRenameImpact', {
                      from: item.name,
                      to: item.replacement,
                    })}
                {' · '}
                {dashboardTitle(item.manuscriptTitle, locale)}
                {' · '}
                {dashboardTitle(item.layerName, locale)}
                {item.deleted ? ` · ${t(locale, 'app.metadata.varietyLayerDeleted')}` : ''}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
  const custom = (
    <DesktopCustomFields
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
          <p role="alert">{t(locale, 'app.workspace.loadFailed')}</p>
          <PanelButton onClick={() => void model.load()}>
            {t(locale, 'app.dashboard.retry')}
          </PanelButton>
        </>
      )}
      {model.snapshot && (
        <>
          {model.unknown && <p role="status">{t(locale, 'app.metadata.unknown')}</p>}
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
              <PanelButton onClick={model.useLatest}>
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
  return { basic, languages, custom, feedback };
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
