import { useEffect, useRef, useState } from 'react';
import { createDesktopClient, type HistoryScope } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { FormField } from '../components/ui/FormField';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { DesktopHistoryRows } from './DesktopHistoryRows';
import { t, tf, useLocale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';
import { useDesktopHistorySummary } from '../hooks/desktop/useDesktopHistorySummary';
import { useDesktopHistoryJump } from '../hooks/desktop/useDesktopHistoryJump';
import '../styles/pages/desktop-operation-history.css';

export interface HistoryProps {
  host: DesktopReadHost;
  sessionId: string;
  scopeId: HistoryScope;
  refresh?: () => Promise<unknown>;
}

export function DesktopOperationHistoryPanel({
  host,
  sessionId,
  scopeId,
  refresh,
  onClose,
}: HistoryProps & { onClose: () => void }) {
  const locale = useLocale();
  const client = createDesktopClient({ desktopCall: host.desktopCall });
  const summary = useDesktopHistorySummary(client, sessionId, scopeId);
  const { book } = summary;
  const jump = useDesktopHistoryJump(client, sessionId, summary, refresh);
  const { state } = jump;
  const [steps, preview] = useState(0);
  const locked = state.kind === 'busy' || state.kind === 'unknown';
  const title = t(locale, 'app.history.title');
  const name = (id: HistoryScope) => {
    const scope = book?.scopes.find((s) => s.scopeId === id);
    const label = scope ? dashboardTitle(scope.title, locale) : '';
    const value = tf(
      locale,
      id.startsWith('project/') ? 'app.history.project' : 'app.history.manuscript',
      { name: label || id.split('/')[1]! },
    );
    return scope?.deleted ? tf(locale, 'app.history.deleted', { name: value }) : value;
  };
  const close = () => {
    if (locked) return;
    if (state.kind === 'confirm' || (state.kind === 'blocked' && state.drop)) jump.cancel();
    else onClose();
  };
  const usable = !summary.error && (state.kind === 'idle' || state.kind === 'dropped');
  const pending = locked || summary.error || state.kind === 'refresh' || state.kind === 'failed';
  const hint = usable || state.kind === 'busy';
  const scope = useRef<HTMLSelectElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!usable) {
      const element = feedback.current;
      (element?.querySelector('button') ?? element)?.focus({ preventScroll: true });
    } else if (book && !book.rows.length) scope.current?.focus();
  }, [usable, state, book]);
  const action = (direction: 'undo' | 'redo', count: number) =>
    count === 1
      ? t(locale, `app.history.${direction}One`)
      : tf(locale, `app.history.${direction}`, { count });
  return (
    <ModalPanel
      isOpen
      title={title}
      ariaLabel={title}
      className="desktop-history"
      headerClassName="desktop-history-header"
      titleClassName="desktop-history-title"
      bodyClassName="desktop-history-body"
      closeDisabled={locked}
      closeLabel={t(locale, 'app.history.close')}
      onClose={close}
    >
      <FormField className="desktop-history-scope" label={t(locale, 'app.history.scope')}>
        <select
          ref={scope}
          className="input select-caret"
          value={book?.scopeId ?? ''}
          disabled={!book || !usable}
          onChange={(e) => jump.change(e.target.value as HistoryScope)}
        >
          {!book && <option value="">—</option>}
          {book?.scopes.map((scope) => (
            <option key={scope.scopeId} value={scope.scopeId}>
              {name(scope.scopeId)}
            </option>
          ))}
        </select>
      </FormField>
      {book && (
        <>
          {book.interruption && (
            <p>
              {t(
                locale,
                book.interruption.method.startsWith('notes.')
                  ? 'app.history.notes'
                  : 'app.history.interrupted',
              )}{' '}
              {tf(locale, 'app.history.affected', {
                names: new Intl.ListFormat(locale).format(book.interruption.scopes.map(name)),
              })}
            </p>
          )}
          {book.rows.length > 0 && (
            <DesktopHistoryRows
              key={book.scopeId}
              book={book}
              jump={jump}
              usable={usable}
              pending={pending}
              preview={preview}
            />
          )}
        </>
      )}
      <div
        ref={feedback}
        tabIndex={-1}
        aria-live="polite"
        aria-atomic="true"
        data-hint={hint && book?.rows.length ? t(locale, 'app.history.hint') : undefined}
        data-busy={hint && book?.rows.length ? t(locale, 'app.history.busy') : undefined}
        className={hint ? 'desktop-history-hint' : 'desktop-history-feedback'}
      >
        {hint && (
          <span>
            {state.kind === 'idle' &&
              !summary.error &&
              (!book
                ? t(locale, 'app.history.loading')
                : book.rows.length
                  ? steps
                    ? action(steps > 0 ? 'redo' : 'undo', Math.abs(steps))
                    : t(locale, 'app.history.hint')
                  : !book.interruption
                    ? t(locale, 'app.history.empty')
                    : null)}
            {state.kind === 'busy' && t(locale, 'app.history.busy')}
            {state.kind === 'dropped' && t(locale, 'app.history.dropped')}
          </span>
        )}
        {state.kind === 'unknown' && (
          <>
            {t(locale, 'app.history.unknown')}
            <PanelButton variant="primary" onClick={() => void jump.check()}>
              {t(locale, 'app.history.check')}
            </PanelButton>
          </>
        )}
        {state.kind === 'refresh' ? (
          <>
            {t(locale, 'app.history.refresh')}
            <PanelButton onClick={() => void jump.retry()}>
              {t(locale, 'app.history.reload')}
            </PanelButton>
          </>
        ) : (
          ((summary.error && state.kind === 'idle') || state.kind === 'failed') && (
            <>
              {t(locale, book ? 'app.history.failed' : 'app.history.loadFailed')}
              <PanelButton onClick={() => jump.change()}>
                {t(locale, 'app.history.reload')}
              </PanelButton>
            </>
          )
        )}
        {state.kind === 'confirm' && (
          <>
            <div className="desktop-history-message">
              <strong>{action(state.plan.direction, state.plan.count)}</strong>
              <p>
                {tf(locale, 'app.history.confirm', {
                  names: new Intl.ListFormat(locale).format(state.plan.scopes.map(name)),
                })}
              </p>
            </div>
            <div className="desktop-history-actions">
              <PanelButton onClick={jump.cancel}>{t(locale, 'app.history.cancel')}</PanelButton>
              <PanelButton variant="primary" onClick={() => void jump.confirm()}>
                {action(state.plan.direction, state.plan.count)}
              </PanelButton>
            </div>
          </>
        )}
        {state.kind === 'blocked' && (
          <>
            <div className="desktop-history-message">
              <strong className="desktop-history-warning">
                {state.block.reason === 'proofReferenced'
                  ? t(locale, 'app.history.proofBlockTitle')
                  : state.block.reason === 'shared'
                    ? tf(locale, 'app.history.blocked', { name: name(state.block.scopeId) })
                    : t(locale, `app.history.${state.block.reason}`)}
              </strong>
              {state.block.reason === 'proofReferenced' && (
                <p>{t(locale, 'app.history.proofReferenced')}</p>
              )}
              {state.block.safeSteps > 0 && (
                <p>{action(state.plan.direction, state.block.safeSteps)}</p>
              )}
              {state.drop && <p>{t(locale, 'app.history.dropWarning')}</p>}
            </div>
            <div className="desktop-history-actions">
              <PanelButton onClick={jump.cancel}>{t(locale, 'app.history.cancel')}</PanelButton>
              {state.block.reason === 'shared' && (
                <PanelButton onClick={() => jump.change(state.block.scopeId)}>
                  {t(locale, 'app.history.view')}
                </PanelButton>
              )}
              {state.block.safeTarget && (
                <PanelButton variant="primary" onClick={() => jump.choose(state.block.safeTarget!)}>
                  {t(locale, 'app.history.safe')}
                </PanelButton>
              )}
              {state.block.reason === 'stale' && !state.block.safeSteps && (
                <PanelButton variant={state.drop ? 'danger' : 'danger-subtle'} onClick={jump.drop}>
                  {t(locale, 'app.history.drop')}
                </PanelButton>
              )}
            </div>
          </>
        )}
      </div>
    </ModalPanel>
  );
}
