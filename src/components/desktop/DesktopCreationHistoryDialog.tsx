import { useEffect, useRef } from 'react';
import type { DesktopReadHost } from '../../desktop/projectReadHost';
import type { ProjectCreationHistoryView } from '../../desktop/projectCreationTypes';
import { useDesktopCreationHistoryController } from '../../pages/useDesktopCreationHistoryController';
import { dashboardTitle } from '../../pages/desktopDashboardDisplay';
import { DesktopProjectCreationDialog } from './DesktopProjectCreationDialog';
import { ModalPanel } from '../ui/ModalPanel';
import { PanelButton } from '../ui/PanelButton';
import { t, useLocale } from '../../i18n';
import '../../styles/pages/desktop-project-creation.css';

type Entry = ProjectCreationHistoryView['entries'][number];
export function DesktopCreationHistoryDialog({
  host,
  onOpened,
  onClose,
}: {
  host: DesktopReadHost;
  onOpened: (id: string) => void;
  onClose: () => void;
}) {
  const locale = useLocale();
  const model = useDesktopCreationHistoryController(host);
  const root = useRef<HTMLDivElement>(null);
  const focusReturn = useRef<{ key: string; action: 'recover' | 'abandon' } | 'clear' | null>(null);
  useEffect(() => {
    if (
      model.busy ||
      model.recovery !== null ||
      model.confirm !== null ||
      focusReturn.current === null
    )
      return;
    const target = focusReturn.current;
    focusReturn.current = null;
    const frame = requestAnimationFrame(() => {
      const button =
        target === 'clear'
          ? root.current?.querySelector<HTMLButtonElement>('[data-creation-history-clear]')
          : Array.from(
              root.current?.querySelectorAll<HTMLButtonElement>('[data-creation-key]') ?? [],
            ).find(
              (element) =>
                element.dataset.creationKey === target.key &&
                element.dataset.creationAction === target.action,
            );
      (
        button ?? root.current?.querySelector<HTMLButtonElement>('[data-creation-history-done]')
      )?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [model.busy, model.recovery, model.confirm, model.view?.reviewId]);
  const label = (entry: Entry) =>
    entry.title
      ? dashboardTitle(entry.title, locale)
      : entry.state === 'terminal'
        ? t(locale, 'app.creationHistory.olderName')
        : model.unknownLabel(model.entries.findIndex((row) => row.key === entry.key));
  const state = (entry: Entry) =>
    t(
      locale,
      entry.state === 'unresolved'
        ? 'app.creationHistory.pending'
        : entry.state === 'unknown'
          ? 'app.creationHistory.unknown'
          : entry.outcome === 'abandoned'
            ? 'app.creationHistory.abandoned'
            : entry.outcome === 'cancelled'
              ? 'app.creationHistory.cancelled'
              : 'app.creationHistory.completed',
    );
  const controls = {
    className: 'desktop-creation-dialog creation-history-dialog',
    titleClassName: 'creation-dialog-title',
    headerClassName: 'creation-dialog-header',
    bodyClassName: 'creation-dialog-body',
    footerClassName: 'creation-dialog-footer',
    closeLabel: t(locale, 'app.dashboard.close'),
  };
  const recover = (entry: Entry) => {
    focusReturn.current = { key: entry.key, action: 'recover' };
    void model.recover(entry.key);
  };
  if (model.recovery !== null)
    return (
      <DesktopProjectCreationDialog
        host={host}
        recovery={model.recovery}
        onOpened={onOpened}
        onClose={model.returnFromRecovery}
      />
    );
  const confirmation = model.confirm;
  const abandoned =
    typeof confirmation === 'object' && confirmation !== null
      ? model.entries.find((entry) => entry.operationId === confirmation.abandon)
      : null;
  return (
    <>
      <ModalPanel
        {...controls}
        isOpen={model.confirm === null}
        containerRef={root}
        onClose={onClose}
        closeDisabled={model.busy}
        title={t(locale, 'app.creationHistory.title')}
        footer={
          <>
            {model.entries.length > 0 && (
              <>
                <PanelButton
                  disabled={model.busy || !model.valid}
                  onClick={() => void model.change('compact')}
                >
                  {t(locale, 'app.creationHistory.compact')}
                </PanelButton>
                <PanelButton
                  disabled={!model.canClear}
                  title={
                    !model.canClear ? t(locale, 'app.creationHistory.resolveFirst') : undefined
                  }
                  data-creation-history-clear
                  onClick={() => {
                    focusReturn.current = 'clear';
                    model.beginClear();
                  }}
                >
                  {t(locale, 'app.creationHistory.clear')}
                </PanelButton>
              </>
            )}
            <PanelButton
              variant="primary"
              disabled={model.busy}
              data-creation-history-done
              onClick={onClose}
            >
              {t(locale, 'app.dashboard.done')}
            </PanelButton>
          </>
        }
      >
        <div className="creation-history-content">
          <p className="creation-hint">{t(locale, 'app.creationHistory.description')}</p>
          {model.busy && <p role="status">{t(locale, 'app.workspace.loading')}</p>}
          {model.failed && (
            <div role="alert">
              <p>{t(locale, 'app.creationHistory.unavailable')}</p>
              <PanelButton disabled={model.busy} onClick={() => void model.load()}>
                {t(locale, 'app.dashboard.retry')}
              </PanelButton>
            </div>
          )}
          {model.view && model.entries.length === 0 && (
            <p>{t(locale, 'app.creationHistory.empty')}</p>
          )}
          <ul className="creation-history-list">
            {model.entries.map((entry) => (
              <li key={entry.key}>
                <p>
                  {label(entry)} · {state(entry)}
                </p>
                {entry.target !== undefined && (
                  <p className="creation-hint creation-full-path">{entry.target}</p>
                )}
                {entry.terminalAt !== undefined && (
                  <time
                    className="creation-hint"
                    dateTime={new Date(entry.terminalAt).toISOString()}
                  >
                    {new Intl.DateTimeFormat(locale, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }).format(new Date(entry.terminalAt))}
                  </time>
                )}
                {entry.state === 'unknown' && (
                  <p className="creation-hint">{t(locale, 'app.creationHistory.unknownHint')}</p>
                )}
                <div className="creation-history-actions">
                  {(entry.state === 'unresolved' ||
                    (entry.state === 'terminal' &&
                      entry.outcome === 'closed-committed' &&
                      entry.target !== undefined)) && (
                    <PanelButton
                      disabled={model.busy || !model.valid}
                      data-creation-key={entry.key}
                      data-creation-action="recover"
                      onClick={() => recover(entry)}
                    >
                      {t(
                        locale,
                        entry.state === 'unresolved'
                          ? 'app.creationHistory.continue'
                          : 'app.creationHistory.verifyOpen',
                      )}
                    </PanelButton>
                  )}
                  {entry.state !== 'terminal' && entry.operationId !== null && (
                    <PanelButton
                      variant="ghost"
                      disabled={model.busy || !model.valid}
                      data-creation-key={entry.key}
                      data-creation-action="abandon"
                      onClick={() => {
                        focusReturn.current = { key: entry.key, action: 'abandon' };
                        model.setConfirm({ abandon: entry.operationId! });
                      }}
                    >
                      {t(locale, 'app.creation.abandon')}
                    </PanelButton>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {model.entries.length > 0 && (
            <p className="creation-hint">{t(locale, 'app.creationHistory.retention')}</p>
          )}
        </div>
      </ModalPanel>
      {model.confirm !== null && (
        <ModalPanel
          {...controls}
          isOpen
          onClose={() => {
            if (!model.busy) model.setConfirm(null);
          }}
          closeDisabled={model.busy}
          title={t(
            locale,
            model.confirm === 'clear'
              ? 'app.creationHistory.clearTitle'
              : 'app.creationHistory.abandonTitle',
          )}
          footer={
            <>
              <PanelButton autoFocus disabled={model.busy} onClick={() => model.setConfirm(null)}>
                {t(locale, 'app.dashboard.cancel')}
              </PanelButton>
              <PanelButton
                variant="primary"
                disabled={
                  model.busy ||
                  !model.valid ||
                  (model.confirm === 'clear' && (!model.canClear || !model.acknowledged))
                }
                onClick={() =>
                  void (model.confirm === 'clear'
                    ? model.change('clear', model.checked)
                    : abandoned?.operationId
                      ? model.change('abandon', abandoned.operationId)
                      : Promise.resolve())
                }
              >
                {t(
                  locale,
                  model.confirm === 'clear'
                    ? 'app.creationHistory.clearConfirm'
                    : 'app.creation.abandon',
                )}
              </PanelButton>
            </>
          }
        >
          <p>
            {t(
              locale,
              model.confirm === 'clear'
                ? 'app.creationHistory.clearHint'
                : 'app.creationHistory.abandonHint',
            )}
          </p>
          {abandoned && <p>{label(abandoned)}</p>}
          {model.confirm === 'clear' && model.unknown.length > 0 && (
            <div className="creation-history-acknowledgements">
              <p>{t(locale, 'app.creationHistory.acknowledge')}</p>
              {model.unknown.map((entry) => (
                <label key={entry.key}>
                  <input
                    type="checkbox"
                    checked={model.checked.includes(entry.key)}
                    disabled={model.busy}
                    onChange={() => model.toggle(entry.key)}
                  />
                  <span>{label(entry)}</span>
                </label>
              ))}
            </div>
          )}
          {model.confirm === 'clear' && (
            <p className="creation-hint">{t(locale, 'app.creationHistory.expirationHint')}</p>
          )}
        </ModalPanel>
      )}
    </>
  );
}
