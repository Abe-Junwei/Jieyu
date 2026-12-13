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
  const disabled = model.busy || model.unknown;
  const dialectLine = (names: string[] | undefined) =>
    names?.length
      ? `${t(locale, 'app.creation.dialects')}${locale === 'zh-CN' ? '：' : ': '}${names.join(locale === 'zh-CN' ? '、' : ', ')}`
      : null;
  return (
    <>
      <ModalPanel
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
            <p role="alert">{t(locale, 'app.workspace.loadFailed')}</p>
            <PanelButton onClick={() => void model.load()}>
              {t(locale, 'app.dashboard.retry')}
            </PanelButton>
          </>
        ) : model.busy && model.catalog.length === 0 ? (
          <p role="status">{t(locale, 'app.workspace.loading')}</p>
        ) : (
          <>
            <FormField label={t(locale, 'app.manuscript.name')} htmlFor="manuscript-name">
              <input
                aria-invalid={model.validationAttempt > 0 && !model.name.trim()}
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
                  disabled={disabled || !host.chooseProjectAsset}
                  onClick={() => void assets.choose()}
                >
                  {model.source?.asset.display_name ?? t(locale, 'app.assets.import')}
                </PanelButton>
              )}
              {model.mode === 'import' && assets.chooseFailed && (
                <p role="alert">{t(locale, 'app.assets.chooseFailed')}</p>
              )}
              {model.source && (
                <DesktopMediaQualification
                  status={model.source.asset.media_qualification_status ?? 'ready'}
                />
              )}
            </fieldset>
            {(['object', 'working'] as const).map((role) => (
              <fieldset key={role} className="manuscript-recording">
                <legend>{t(locale, `app.creation.${role}`)}</legend>
                <div className="manuscript-language-list">
                  {model.allowed[role].map((entry) => {
                    const checked = model.lists[role].some(
                      (row) => row.language.draftId === entry.language.draftId,
                    );
                    const dialect = dialectLine(entry.dialects);
                    if (
                      featureFlags.desktopFieldworkPanelsEnabled &&
                      model.allowed[role].length === 1
                    )
                      return (
                        <div
                          key={entry.language.draftId}
                          className="manuscript-language-choice language-summary"
                        >
                          <span>{entry.language.label}</span>
                          {dialect && <span className="creation-variety-preview">{dialect}</span>}
                        </div>
                      );
                    return (
                      <div key={entry.language.draftId} className="manuscript-language-choice">
                        <label>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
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
                          <span>{entry.language.label}</span>
                        </label>
                        {dialect ? (
                          <span className="creation-variety-preview">{dialect}</span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            ))}
            <DesktopCustomFields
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
                <p role="status">{t(locale, 'app.metadata.unknown')}</p>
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
