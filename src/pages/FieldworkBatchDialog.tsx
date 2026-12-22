import { FormDisclosure } from '../components/ui/FormDisclosure';
import { useEffect, useRef } from 'react';
import { t, tf, useLocale } from '../i18n';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { assetDialogClasses } from './DesktopAssetPreview';
import { type BatchProps, useFieldworkBatchController } from './useFieldworkBatchController';
import { FieldworkBatchFields, fieldTitle } from './FieldworkBatchFields';
import { BatchSummary } from './FieldworkBatchPreview';
import '../styles/pages/desktop-fieldwork-batch.css';
export function FieldworkBatchDialog(props: BatchProps) {
  const locale = useLocale();
  const model = useFieldworkBatchController(props);
  const { state, data, draft, change, preview } = model;
  const reload = useRef<HTMLButtonElement>(null);
  const unknown = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const node = reload.current ?? unknown.current;
    if (node) {
      node.focus();
      node.scrollIntoView({ block: 'center' });
    }
  }, [state]);
  const names = new Map(props.items.map((i) => [i.id, i.name]));
  const closeLabel = t(locale, 'app.dashboard.close');
  if (model.leaving)
    return (
      <ModalPanel
        isOpen
        hideCloseButton
        {...assetDialogClasses}
        title={t(locale, 'app.batch.discard')}
        onClose={model.stay}
        closeLabel={closeLabel}
        footer={
          <>
            <PanelButton variant="ghost" onClick={model.stay}>
              {t(locale, 'app.metadata.stay')}
            </PanelButton>
            <PanelButton onClick={model.discard}>{t(locale, 'app.metadata.discard')}</PanelButton>
          </>
        }
      >
        <p>{tf(locale, 'app.batch.targets', { count: names.size })}</p>
      </ModalPanel>
    );
  return (
    <ModalPanel
      isOpen
      hideCloseButton
      {...assetDialogClasses}
      titleClassName="form-page-title"
      title={tf(locale, 'app.batch.open', { count: names.size })}
      closeDisabled={model.locked}
      onClose={model.close}
      closeLabel={closeLabel}
      footer={
        <>
          <PanelButton variant="ghost" disabled={model.locked} onClick={model.close}>
            {t(locale, 'app.dashboard.cancel')}
          </PanelButton>
          <PanelButton
            variant="primary"
            disabled={state !== 'unknown' && (state !== 'ready' || !preview?.changes.length)}
            onClick={() => void model.save()}
          >
            {t(
              locale,
              state === 'unknown'
                ? 'app.metadata.check'
                : state === 'saving'
                  ? 'app.batch.pending'
                  : 'app.metadata.save',
            )}
          </PanelButton>
        </>
      }
    >
      <div className="batch-form">
        {state === 'loading' && <p role="status">{t(locale, 'app.workspace.loading')}</p>}
        {(state === 'conflict' || state === 'failed') && (
          <div className="batch-error" role="alert">
            {model.conflict.name} {model.conflict.field && fieldTitle(locale, model.conflict.field)}{' '}
            {t(locale, state === 'failed' ? 'app.workspace.loadFailed' : 'app.batch.conflict')}{' '}
            <PanelButton
              ref={reload}
              size="compact"
              variant="subtle"
              onClick={() => void model.reload()}
            >
              {t(locale, 'app.batch.reload')}
            </PanelButton>
          </div>
        )}
        {state === 'unknown' && (
          <p tabIndex={-1} ref={unknown} role="alert">
            {t(locale, 'app.metadata.unknown')}
          </p>
        )}
        <FormDisclosure
          title={t(locale, 'app.batch.selected')}
          caption={tf(locale, 'app.batch.targets', { count: names.size })}
        >
          {[...names].map(([id, name]) => (
            <p key={id}>{name}</p>
          ))}
        </FormDisclosure>
        {data && (
          <fieldset disabled={state !== 'ready'}>
            <FieldworkBatchFields
              data={data.read}
              options={data.options}
              draft={draft}
              preview={preview}
              targetName={names.get(preview?.target ?? '')}
              change={change}
            />
          </fieldset>
        )}
        {preview && data && state === 'ready' && (
          <BatchSummary preview={preview} names={names} options={data.options} />
        )}
      </div>
    </ModalPanel>
  );
}
