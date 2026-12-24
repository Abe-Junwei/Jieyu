import { useLanguageFilter } from '../components/desktop/useLanguageFilter';
import { SaveOutcomeToast } from '../components/desktop/SaveOutcomeToast';
import { featureFlags } from '../ai/config/featureFlags';
import { DesktopMediaQualification } from './DesktopMediaQualification';
import { DesktopMediaPicker } from './DesktopMediaPicker';
import { DesktopAssetChecking } from './DesktopAssetChecking';
import { DesktopAssetForm } from './DesktopAssetForm';
import { useDesktopAssetImportPicker } from './useDesktopAssetImportPicker';
import type { AssetCatalogItem } from '../app/desktopProjectReadPageAccess';
import { useState } from 'react';
import { DesktopCustomFields } from '../components/desktop/DesktopCustomFields';
import { useFormValidationFocus } from '../hooks/ui/useFormValidationFocus';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { ModalPanel } from '../components/ui/ModalPanel';
import { FormField } from '../components/ui/FormField';
import { PanelButton } from '../components/ui/PanelButton';
import { useDesktopManuscriptCreationController } from './useDesktopManuscriptCreationController';
import { t, useLocale } from '../i18n';
import { shownLanguageNames } from './shownLanguageNames';
import '../styles/pages/desktop-project-creation.css';

export function DesktopManuscriptCreationDialog({
  host,
  sessionId,
  projectId,
  onCreated,
  onClose,
  initialMode,
  initialAsset,
}: {
  host: DesktopReadHost;
  sessionId: string;
  projectId: string;
  onCreated: (id: string) => void;
  onClose: () => void;
  initialMode?: 'none' | 'import';
  initialAsset?: AssetCatalogItem;
}) {
  const [picking, setPicking] = useState(false);
  const [selection, setSelection] = useState<AssetCatalogItem | null>(null);
  const locale = useLocale();
  const model = useDesktopManuscriptCreationController(
    host,
    sessionId,
    projectId,
    onCreated,
    initialMode,
    initialAsset,
  );
  const assets = useDesktopAssetImportPicker(host, sessionId, model.setSource);
  const formRoot = useFormValidationFocus(model.validationAttempt);
  const missingName = model.validationAttempt > 0 && !model.name.trim();
  const missingSource = model.validationAttempt > 0 && model.mode !== 'none' && !model.source;
  const sourceProps = {
    'aria-invalid': missingSource,
    'aria-describedby': missingSource ? 'source-error' : undefined,
  };
  const disabled = model.busy || model.unknown;
  const shownFor = (role: 'object' | 'working') =>
    shownLanguageNames(
      model.languageDirectory,
      model.allowed[role].map((entry) => entry.language.draftId),
      locale,
    );
  const shown = {
    object: shownFor('object'),
    working: shownFor('working'),
  };
  const languageName = (role: 'object' | 'working', language: { draftId: string; label: string }) =>
    shown[role].get(language.draftId) ?? language.label;
  const filter = useLanguageFilter(
    model.catalog.map((language) => {
      const names = (['object', 'working'] as const)
        .map((role) => shown[role].get(language.draftId))
        .filter((name): name is string => Boolean(name));
      return {
        id: language.draftId,
        label: names[0] ?? language.label,
        path: [language.label, ...names].join(' '),
        aliases: (language.definition.aliases ?? [])
          .filter((row) => row.aliasType === 'search')
          .map((row) => row.alias),
      };
    }),
    disabled,
  );
  return (
    <>
      <ModalPanel
        hideCloseButton
        containerRef={formRoot}
        isOpen={!picking && !assets.choosing && !assets.candidate}
        onClose={() => {
          if (!model.busy) onClose();
        }}
        closeDisabled={model.busy}
        title={t(locale, 'app.workspace.new')}
        closeLabel={t(locale, 'app.dashboard.close')}
        className="desktop-creation-dialog"
        titleClassName="creation-dialog-title"
        headerClassName="creation-dialog-header"
        bodyClassName="creation-dialog-body"
        footerClassName="creation-dialog-footer"
        footer={
          <>
            <PanelButton variant="ghost" disabled={model.busy} onClick={onClose}>
              {t(locale, model.unknown ? 'app.metadata.closeUnconfirmed' : 'app.dashboard.cancel')}
            </PanelButton>
            <PanelButton
              variant="primary"
              disabled={model.busy || model.failed}
              onClick={() => void (model.unknown ? model.check() : model.submit())}
            >
              {t(locale, model.unknown ? 'app.metadata.check' : 'app.manuscript.create')}
            </PanelButton>
          </>
        }
      >
        {model.failed ? (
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
        ) : model.busy && model.catalog.length === 0 ? (
          <p role="status">{t(locale, 'app.workspace.loading')}</p>
        ) : (
          <>
            <FormField
              label={t(locale, 'app.manuscript.name')}
              htmlFor="manuscript-name"
              error={
                missingName ? (
                  <span id="manuscript-name-error">{t(locale, 'app.metadata.nameRequired')}</span>
                ) : undefined
              }
            >
              <input
                aria-invalid={missingName}
                aria-describedby={missingName ? 'manuscript-name-error' : undefined}
                id="manuscript-name"
                autoFocus
                value={model.name}
                disabled={disabled}
                onChange={(event) => model.setName(event.target.value)}
              />
            </FormField>
            <fieldset className="manuscript-recording">
              <legend>{t(locale, 'app.material.sourceLabel')}</legend>
              <div>
                {(['existing', 'import', 'none'] as const).map((mode) => (
                  <label key={mode}>
                    <input
                      type="radio"
                      name="manuscript-recording"
                      checked={model.mode === mode}
                      disabled={disabled}
                      onChange={() => {
                        model.setMode(mode);
                        model.setSource(null);
                      }}
                    />
                    {t(locale, `app.manuscript.${mode}`)}
                  </label>
                ))}
              </div>
              {model.mode === 'existing' && (
                <PanelButton
                  {...sourceProps}
                  disabled={disabled}
                  onClick={() => {
                    setSelection(model.source);
                    setPicking(true);
                  }}
                >
                  {model.source?.asset.display_name ?? t(locale, 'app.material.choose')}
                </PanelButton>
              )}
              {model.mode === 'import' && (
                <PanelButton
                  {...sourceProps}
                  disabled={disabled || !host.chooseProjectAsset}
                  onClick={() => void assets.choose()}
                >
                  {model.source?.asset.display_name ?? t(locale, 'app.assets.import')}
                </PanelButton>
              )}
              {model.mode === 'import' && assets.chooseFailed ? (
                <p id="source-error" role="alert">
                  {t(locale, 'app.assets.chooseFailed')}
                </p>
              ) : (
                missingSource && (
                  <span id="source-error" className="dialog-field-error">
                    {t(locale, 'app.manuscript.sourceRequired')}
                  </span>
                )
              )}
              {model.source && (
                <DesktopMediaQualification
                  status={model.source.asset.media_qualification_status ?? 'ready'}
                />
              )}
            </fieldset>
            {filter.search}
            {(['object', 'working'] as const).map((role) => (
              <fieldset key={role} className="manuscript-recording">
                <legend>{t(locale, `app.creation.${role}`)}</legend>
                {model.validationAttempt > 0 && !model.lists[role].length && (
                  <span className="dialog-field-error" id={role + '-error'}>
                    {t(locale, `app.metadata.${role}Required`)}
                  </span>
                )}
                <div className="manuscript-language-list">
                  {[...model.allowed[role]]
                    .sort(
                      (a, b) =>
                        Number(filter.visible(b.language.draftId)) -
                        Number(filter.visible(a.language.draftId)),
                    )
                    .map((entry) => {
                      const checked = model.lists[role].some(
                        (row) => row.language.draftId === entry.language.draftId,
                      );
                      const name = languageName(role, entry.language);
                      // Matching entries first, with all other checked entries available for review.
                      if (
                        !checked &&
                        model.allowed[role].length > 1 &&
                        !filter.visible(entry.language.draftId)
                      )
                        return null;
                      if (
                        featureFlags.desktopFieldworkPanelsEnabled &&
                        model.allowed[role].length === 1
                      )
                        return (
                          <div
                            key={entry.language.draftId}
                            className="manuscript-language-choice language-summary"
                          >
                            <span>{name}</span>
                          </div>
                        );
                      return (
                        <div key={entry.language.draftId} className="manuscript-language-choice">
                          <label className="panel-checkbox">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={disabled}
                              aria-describedby={
                                model.validationAttempt > 0 && !model.lists[role].length
                                  ? role + '-error'
                                  : undefined
                              }
                              aria-invalid={
                                model.validationAttempt > 0 && model.lists[role].length === 0
                              }
                              onChange={() => {
                                const next = new Set(
                                  model.lists[role].map((row) => row.language.draftId),
                                );
                                if (checked) next.delete(entry.language.draftId);
                                else next.add(entry.language.draftId);
                                model.setLists((previous) => ({
                                  ...previous,
                                  [role]: model.allowed[role].filter((row) =>
                                    next.has(row.language.draftId),
                                  ),
                                }));
                              }}
                            />
                            <span>{name}</span>
                          </label>
                        </div>
                      );
                    })}
                </div>
              </fieldset>
            ))}
            <DesktopCustomFields
              inlineErrors
              host={host}
              sessionId={sessionId}
              definitions={model.manuscriptDefinitions}
              values={model.fieldValues}
              onChange={model.setFieldValues}
              disabled={disabled}
              validationAttempt={model.validationAttempt}
            />
            {model.busy && <p role="status">{t(locale, 'app.workspace.loading')}</p>}
            {model.unknown && (
              <>
                <SaveOutcomeToast />
                <p>{t(locale, 'app.metadata.unconfirmedHint')}</p>
              </>
            )}
          </>
        )}
        {model.errorText && (
          <p className="panel-form-error" role="alert">
            {model.errorText}
          </p>
        )}
      </ModalPanel>
      {assets.choosing && <DesktopAssetChecking onCancel={assets.cancelChoose} />}
      {assets.candidate && (
        <DesktopAssetForm
          host={host}
          sessionId={sessionId}
          source={{ kind: 'import', candidate: assets.candidate }}
          onClose={assets.closeImport}
          onSaved={assets.bindSaved}
        />
      )}
      {picking && (
        <DesktopMediaPicker
          host={host}
          sessionId={sessionId}
          allowImport={false}
          selectedId={selection?.asset.id ?? null}
          onSelect={setSelection}
          onClose={() => setPicking(false)}
          onConfirm={() => {
            model.setSource(selection);
            setPicking(false);
          }}
          canConfirm={selection !== null}
          busy={false}
          frozen={false}
          error=""
        />
      )}
    </>
  );
}
