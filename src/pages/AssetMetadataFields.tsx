import { featureFlags } from '../ai/config/featureFlags';
import { FileNameSuffix } from './FileNameSuffix';
import { ImportNamingFields } from './ImportNamingFields';
import { FormSectionHeading } from '../components/ui/FormLayout';
import { DesktopAssetSensitivity } from './DesktopAssetSensitivity';
import { MaterialFields } from './MaterialFields';
import { DesktopAssetLanguages } from './DesktopAssetLanguages';
import { Fragment } from 'react';
import { DesktopCaptureFields } from './DesktopCaptureFields';
import { FormField } from '../components/ui/FormField';
import { FormDisclosure } from '../components/ui/FormDisclosure';
import { importGroupCaptions } from './desktopAssetImportDraft';

import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, useLocale } from '../i18n';
import type { useDesktopAssetFormController } from './useDesktopAssetFormController';
import { MetadataDisclosure } from './MetadataDisclosure';
type FieldKey = 'displayName' | 'description' | 'sourceText' | 'licenseText' | 'accessText';

export function AssetMetadataFields({
  model,
  host,
  sessionId,
  disabled,
  fileInfo,
  hideAssociationInformation = false,
}: {
  model: ReturnType<typeof useDesktopAssetFormController>;
  host: DesktopReadHost;
  sessionId: string;
  disabled: boolean;
  fileInfo: string;
  hideAssociationInformation?: boolean;
}) {
  const locale = useLocale();
  const nameError =
    model.invalid && !model.fields.displayName.trim()
      ? t(locale, 'app.assets.nameRequired')
      : model.nameError;
  const missingName = !!nameError;
  const original = model.snapshot?.asset.display_name ?? '';
  const dot = original.lastIndexOf('.');
  const suffix =
    featureFlags.desktopAssetNamingEnabled && dot > 0 && dot < original.length - 1
      ? original.slice(dot).toLowerCase()
      : '';
  const field = (key: FieldKey) => {
    const Field =
      model.captureEnabled && !model.importFields && key !== 'displayName' ? 'textarea' : 'input';
    return (
      <Fragment key={key}>
        <FormField
          label={t(locale, `app.assets.${key}`)}
          htmlFor={`asset-${key}`}
          error={
            key === 'displayName' && missingName ? (
              <span id="asset-name-error" role="alert">
                {nameError}
              </span>
            ) : null
          }
        >
          {key === 'displayName' && suffix ? (
            <div className="import-naming-stem">
              <input
                id="asset-displayName"
                className="panel-input"
                autoFocus
                required
                disabled={disabled}
                aria-invalid={missingName}
                aria-describedby={missingName ? 'asset-name-error asset-suffix' : 'asset-suffix'}
                value={model.fields.displayName.slice(0, -suffix.length)}
                onChange={(e) =>
                  model.setFields({
                    ...model.fields,
                    displayName: e.target.value.trim() ? e.target.value + suffix : '',
                  })
                }
              />
              <FileNameSuffix id="asset-suffix" extension={suffix} />
            </div>
          ) : (
            <Field
              {...(Field === 'textarea' ? { rows: 2 } : {})}
              id={`asset-${key}`}
              autoFocus={key === 'displayName'}
              value={model.fields[key] ?? ''}
              disabled={disabled}
              required={key === 'displayName'}
              aria-invalid={key === 'displayName' && missingName}
              aria-describedby={
                key === 'displayName' && missingName ? 'asset-name-error' : undefined
              }
              placeholder={key === 'displayName' ? undefined : t(locale, 'app.assets.notDeclared')}
              onChange={(event) =>
                model.setFields({
                  ...model.fields,
                  [key]:
                    event.target.value.trim() === '' && key !== 'displayName'
                      ? null
                      : event.target.value,
                })
              }
            />
          )}
        </FormField>
        {key === 'displayName' && fileInfo !== '' && (
          <div className="metadata-original">
            {t(locale, 'app.assets.fileInfo')} · {fileInfo}
          </div>
        )}
      </Fragment>
    );
  };
  const sharing = (
    <label className="panel-checkbox metadata-range">
      <input
        id="asset-sharing-allowed"
        type="checkbox"
        disabled={disabled}
        checked={model.fields.sharingAllowed === 1}
        onChange={(event) =>
          model.setFields({ ...model.fields, sharingAllowed: event.target.checked ? 1 : 0 })
        }
      />
      <span>{t(locale, 'app.assets.sharingAllowed')}</span>
    </label>
  );
  const sensitivity = model.loadFailed ? null : (model.conflict ?? model.snapshot)?.sensitivity;
  const access = (
    <>
      {sensitivity && <DesktopAssetSensitivity mode="info" value={sensitivity} />}
      {field('licenseText')}
      {field('accessText')}
      {sharing}
    </>
  );
  if (model.importFields) {
    const captions = importGroupCaptions(model.fields, model.capture);
    const association =
      model.association && !hideAssociationInformation
        ? (['purposeNote', 'additionalRestriction'] as const).map((key) => (
            <FormField key={key} label={t(locale, `app.assets.${key}`)} htmlFor={`import-${key}`}>
              <input
                id={`import-${key}`}
                disabled={disabled}
                value={model.association?.information[key] ?? ''}
                onChange={(event) =>
                  model.setAssociation((current) =>
                    current
                      ? {
                          ...current,
                          information: {
                            ...current.information,
                            [key]: event.target.value.trim() ? event.target.value : null,
                          },
                        }
                      : null,
                  )
                }
              />
            </FormField>
          ))
        : null;
    return (
      <div className="metadata-groups">
        {model.naming ? (
          <ImportNamingFields naming={model.naming} {...{ host, sessionId, disabled }} />
        ) : (
          field('displayName')
        )}
        <FormDisclosure
          compact={!!model.naming}
          title={t(locale, 'app.metadata.basic')}
          caption={captions.basic}
        >
          {field('description')}
          {field('sourceText')}
        </FormDisclosure>
        <FormDisclosure
          compact={!!model.naming}
          title={t(locale, 'app.assets.importCapture')}
          caption={captions.capture}
        >
          <DesktopCaptureFields
            disabled={disabled}
            draft={model.capture}
            onChange={model.setCapture}
            attempted={model.validationAttempt}
          />
        </FormDisclosure>
        <FormDisclosure
          compact={!!model.naming}
          title={t(locale, 'app.assets.importAccess')}
          caption={captions.access}
        >
          {access}
          {association}
        </FormDisclosure>
      </div>
    );
  }
  if (!model.captureEnabled)
    return (
      <>
        {field('displayName')}
        {field('description')}
        {field('sourceText')}
        {access}
      </>
    );
  const capture = model.capture;
  return (
    <div className="metadata-groups">
      <FormSectionHeading>{t(locale, 'app.metadata.basic')}</FormSectionHeading>
      {field('displayName')}
      <DesktopAssetLanguages
        host={host}
        sessionId={sessionId}
        original={model.snapshot!.languages ?? []}
        rows={model.languages}
        change={model.setLanguages}
        disabled={disabled}
      />
      <MaterialFields
        host={host}
        sessionId={sessionId}
        disabled={disabled}
        target={{ kind: 'asset', id: model.snapshot!.asset.id }}
        revision={model.snapshot!.asset.metadata_revision}
        generation={model.snapshot!.asset.lifecycle_generation}
        initial={model.snapshot!.relations}
        edit={model.material}
        onPending={model.setPendingPeople}
        change={model.setMaterial}
      />

      <MetadataDisclosure
        page="asset"
        group="capture"
        initial={Object.values(capture).some(Boolean)}
        title={t(locale, 'app.metadata.capture')}
        caption={capture.startDate || capture.locationText}
      >
        <DesktopCaptureFields
          disabled={disabled}
          draft={model.capture}
          onChange={model.setCapture}
          attempted={model.validationAttempt}
        />
      </MetadataDisclosure>
      <MetadataDisclosure
        page="asset"
        group="source"
        title={t(locale, 'app.metadata.sourceGroup')}
        caption={model.fields.sourceText || model.fields.description || ''}
      >
        {field('sourceText')}
        {field('description')}
      </MetadataDisclosure>
      <MetadataDisclosure
        page="asset"
        group="access"
        title={t(locale, 'app.metadata.accessGroup')}
        caption={[
          sensitivity && t(locale, 'app.assets.sensitivity'),
          model.fields.accessText || model.fields.licenseText,
        ]
          .filter(Boolean)
          .join(' · ')}
      >
        {access}
      </MetadataDisclosure>
    </div>
  );
}
