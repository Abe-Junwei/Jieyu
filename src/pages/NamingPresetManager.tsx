import { useEffect, useRef } from 'react';
import type { NamingPreset } from '../app/desktopProjectReadPageAccess';
import { PresetEditor } from './NamingPresetManagerEditor';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, useLocale } from '../i18n';
import {
  draftOf,
  lastNumber,
  sample,
  usePresetManager,
  type ManagerProps,
} from './NamingPresetManagerModel';
import '../styles/pages/import-naming.css';
import '../styles/pages/naming-preset-manager.css';

type Model = ReturnType<typeof usePresetManager>;

export function NamingPresetManager(props: ManagerProps) {
  return <Manager key={props.sessionId} {...props} />;
}
function Manager(props: ManagerProps) {
  const locale = useLocale();
  const model = usePresetManager(props);
  const { view, catalog, locked, message, loadFailed, trigger, leave, open } = model;
  const root = useRef<HTMLDivElement>(null);
  const title =
    view.kind === 'list'
      ? t(locale, 'app.naming.manager.manage')
      : view.kind === 'editor'
        ? t(locale, view.preset ? 'app.naming.manager.update' : 'app.naming.manager.create')
        : view.kind === 'discard'
          ? t(locale, 'app.naming.manager.discardTitle')
          : view.action === 'delete'
            ? t(locale, 'app.naming.manager.removeTitle')
            : tf(locale, 'app.naming.manager.disableTitle', { name: view.preset.name });

  useEffect(() => {
    const panel = root.current;
    if (!panel) return;
    const preferred = panel.querySelector<HTMLElement>('[data-preset-focus]');
    const origin = Array.from(panel.querySelectorAll<HTMLElement>('[data-preset-origin]')).find(
      (el) => el.dataset.presetOrigin === trigger.current,
    );
    (model.pending
      ? panel.querySelector<HTMLElement>('[data-preset-check]')
      : (origin ?? preferred)
    )?.focus();
  }, [view.kind, catalog, trigger, model.pending, loadFailed]);
  const disabled = locked || !catalog;
  function footer() {
    if (model.pending)
      return (
        <PanelButton
          data-preset-check
          variant="primary"
          disabled={model.busy}
          onClick={model.check}
        >
          {t(locale, 'app.metadata.check')}
        </PanelButton>
      );
    if (view.kind === 'list')
      return (
        <>
          <PanelButton
            data-preset-focus
            variant="ghost"
            disabled={disabled}
            onClick={() => open({ kind: 'editor', draft: draftOf() }, 'new')}
          >
            {t(locale, 'app.naming.manager.new')}
          </PanelButton>
          <PanelButton variant="primary" disabled={locked} onClick={leave}>
            {t(locale, 'app.naming.manager.done')}
          </PanelButton>
        </>
      );
    const cancel = (
      <PanelButton data-preset-focus disabled={locked} variant="ghost" onClick={leave}>
        {t(
          locale,
          view.kind === 'discard' ? 'app.naming.manager.continue' : 'app.dashboard.cancel',
        )}
      </PanelButton>
    );
    if (view.kind === 'editor')
      return (
        <>
          {cancel}
          <PanelButton
            variant="primary"
            type="submit"
            form="naming-preset-edit"
            disabled={disabled || Object.keys(model.errors).length > 0}
          >
            {t(locale, props.createOnly ? 'app.naming.manager.saveUse' : 'app.metadata.save')}
          </PanelButton>
        </>
      );
    if (view.kind === 'discard')
      return (
        <>
          {cancel}
          <PanelButton variant="danger" onClick={model.finish}>
            {t(locale, 'app.naming.manager.discard')}
          </PanelButton>
        </>
      );
    return (
      <>
        {cancel}
        <PanelButton
          variant={view.action === 'delete' ? 'danger' : 'primary'}
          disabled={locked}
          onClick={() =>
            model.commit({
              action: view.action,
              id: view.preset.id,
              expectedRevision: view.preset.revision,
            })
          }
        >
          {t(locale, `app.naming.manager.${view.action}`)}
        </PanelButton>
      </>
    );
  }
  return (
    <ModalPanel
      isOpen
      hideCloseButton
      className="desktop-creation-dialog naming-dialog naming-preset-manager"
      headerClassName="creation-dialog-header"
      titleClassName="creation-dialog-title"
      bodyClassName="creation-dialog-body"
      footerClassName="creation-dialog-footer"
      title={title}
      footer={footer()}
      onClose={leave}
      containerRef={root}
    >
      {loadFailed ? (
        <>
          <p role="alert">{t(locale, 'app.workspace.loadFailed')}</p>
          <PanelButton data-preset-focus variant="subtle" onClick={model.reload}>
            {t(locale, 'app.dashboard.retry')}
          </PanelButton>
        </>
      ) : !catalog ? (
        <p role="status">{t(locale, 'app.workspace.loading')}</p>
      ) : view.kind === 'list' ? (
        <PresetList model={model} extension={props.extension ?? ''} />
      ) : view.kind === 'editor' ? (
        <PresetEditor model={model} extension={props.extension ?? ''} />
      ) : view.kind === 'discard' ? (
        <p>{t(locale, 'app.naming.manager.discardBody')}</p>
      ) : view.action === 'delete' ? (
        <p>{tf(locale, 'app.naming.manager.removeBody', { name: view.preset.name })}</p>
      ) : (
        <>
          <p>
            {t(locale, 'app.naming.manager.disableBody')}
            {props.continuousId === view.preset.id && t(locale, 'app.naming.manager.continuous')}
          </p>
          <p className="preset-secondary">{t(locale, 'app.naming.manager.keep')}</p>
        </>
      )}
      {message && <p role="alert">{message}</p>}
    </ModalPanel>
  );
}

function PresetList({ model, extension }: { model: Model; extension: string }) {
  const locale = useLocale();
  const { rows, locked, open } = model;
  if (!rows.length)
    return (
      <>
        <p>{t(locale, 'app.naming.manager.empty')}</p>
        <p className="preset-secondary">{t(locale, 'app.naming.manager.emptyHint')}</p>
      </>
    );
  function row(preset: NamingPreset) {
    const { id, name, prefix, nextNumber, active, usedHigh } = preset;
    const exhausted = nextNumber > lastNumber;
    function button(action: 'edit' | 'disable' | 'delete' | 'enable') {
      const label = t(locale, `app.naming.manager.${action}`);
      const origin = action === 'edit' || action === 'enable' || exhausted ? id : id + ':remove';
      return (
        <PanelButton
          size="compact"
          variant={action === 'delete' ? 'danger-subtle' : 'subtle'}
          disabled={locked}
          aria-label={tf(locale, 'app.naming.manager.action', { action: label, name })}
          data-preset-origin={origin}
          onClick={() => {
            if (action === 'edit') open({ kind: 'editor', preset, draft: draftOf(preset) }, origin);
            else if (action === 'enable')
              model.commit({ action, id, expectedRevision: preset.revision });
            else open({ kind: 'confirm', preset, action }, origin);
          }}
        >
          {label}
        </PanelButton>
      );
    }
    return (
      <div key={id} className="preset-row">
        <span>{name}</span>
        <span className="preset-secondary">
          {exhausted
            ? t(locale, 'app.naming.manager.exhausted')
            : (model.catalog?.previews.get(id) ?? sample(prefix, nextNumber, extension))}
        </span>
        <div className="preset-actions">
          {active ? (
            <>
              {!exhausted && button('edit')}
              {button(usedHigh ? 'disable' : 'delete')}
            </>
          ) : (
            button('enable')
          )}
        </div>
      </div>
    );
  }
  return (
    <>
      <div>
        <div className="preset-row preset-head">
          <span>{t(locale, 'app.naming.manager.name')}</span>
          <span>{t(locale, 'app.naming.manager.next')}</span>
        </div>
        {rows.filter((r) => r.active).map(row)}
      </div>
      {rows.some((r) => !r.active) && (
        <div>
          <div className="preset-secondary">{t(locale, 'app.naming.manager.inactive')}</div>
          {rows.filter((r) => !r.active).map(row)}
        </div>
      )}
      <p className="preset-secondary">{t(locale, 'app.naming.manager.hint')}</p>
    </>
  );
}
