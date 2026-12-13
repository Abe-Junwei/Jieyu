import { useEffect, useRef } from 'react';
import { createDesktopClient, type HistoryScope } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { FormField } from '../components/ui/FormField';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { t, tf, useLocale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';
import { useDesktopHistorySummary, type Summary } from '../hooks/desktop/useDesktopHistorySummary';
import { useDesktopHistoryJump } from '../hooks/desktop/useDesktopHistoryJump';
import '../styles/pages/desktop-operation-history.css';

export interface HistoryProps {
  host: DesktopReadHost;
  sessionId: string;
  scopeId: HistoryScope;
  refresh?: () => Promise<unknown>;
}

function HistoryRows({
  book,
  jump,
}: {
  book: Summary;
  jump: ReturnType<typeof useDesktopHistoryJump>;
}) {
  const locale = useLocale();
  // Only the presentation is newest-first. Jump planning uses the writer's original order.
  const rows = [null, ...book.rows].reverse();
  const current = rows.findIndex((row) => (row?.frameId ?? null) === book.current);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const active = list.current?.querySelector<HTMLButtonElement>('[aria-current="step"]');
    active?.focus();
    active?.scrollIntoView?.({ block: 'nearest' });
  }, [book, jump.state.kind]);
  return (
    <div
      className="desktop-history-list"
      ref={list}
      onKeyDown={(e) => {
        if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
        const buttons = Array.from(e.currentTarget.querySelectorAll('button'));
        const i = buttons.indexOf(e.target as HTMLButtonElement);
        if (i < 0) return;
        e.preventDefault();
        buttons[
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? buttons.length - 1
              : i + (e.key === 'ArrowUp' ? -1 : 1)
        ]?.focus();
      }}
    >
      {rows.map((row, i) => {
        const active = i === current,
          future = i < current;
        return (
          <PanelButton
            variant="choice"
            key={row?.frameId ?? 'initial'}
            aria-current={active ? 'step' : undefined}
            className="desktop-history-row"
            tabIndex={active ? 0 : -1}
            onClick={() =>
              jump.choose(row ? { kind: 'after', frameId: row.frameId } : { kind: 'initial' })
            }
          >
            <JieyuIcon
              name={active ? 'Check' : future ? 'Redo2' : 'Undo2'}
              aria-hidden
              className={JIEYU_ICON_INLINE}
            />
            <span>
              {row
                ? t(locale, row.renamed ? 'app.history.rename' : `app.history.kind.${row.kind}`)
                : t(locale, 'app.history.initial')}
              {row?.material && ' · ' + row.material}
              {row?.segment && ' · ' + tf(locale, 'app.history.segment', { number: row.segment })}
            </span>
            {row && row.scopeIds.length > 1 && (
              <small className="desktop-history-shared">
                {tf(locale, 'app.history.shared', { count: row.scopeIds.length })}
              </small>
            )}
            {active || future ? (
              <small>{t(locale, active ? 'app.history.current' : 'app.history.redoable')}</small>
            ) : null}
          </PanelButton>
        );
      })}
    </div>
  );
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
  const usable = state.kind === 'idle' || state.kind === 'dropped';
  const feedback = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!usable || summary.error) feedback.current?.querySelector('button')?.focus();
  }, [usable, state, summary.error]);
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
      {book && (
        <>
          <FormField className="desktop-history-scope" label={t(locale, 'app.history.scope')}>
            <select
              className="input select-caret"
              value={book.scopeId}
              disabled={!usable}
              onChange={(e) => jump.change(e.target.value as HistoryScope)}
            >
              {book.scopes.map((scope) => (
                <option key={scope.scopeId} value={scope.scopeId}>
                  {name(scope.scopeId)}
                </option>
              ))}
            </select>
          </FormField>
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
            <div inert={!usable}>
              <HistoryRows book={book} jump={jump} />
            </div>
          )}
        </>
      )}
      <div
        ref={feedback}
        aria-live="polite"
        className={usable ? 'desktop-history-hint' : 'desktop-history-feedback'}
      >
        {state.kind === 'idle' &&
          !summary.error &&
          (!book
            ? t(locale, 'app.history.loading')
            : book.rows.length
              ? t(locale, 'app.history.hint')
              : !book.interruption
                ? t(locale, 'app.history.empty')
                : null)}
        {state.kind === 'busy' && t(locale, 'app.history.busy')}
        {state.kind === 'dropped' && t(locale, 'app.history.dropped')}
        {state.kind === 'unknown' && (
          <>
            {t(locale, 'app.history.unknown')}
            <PanelButton onClick={() => void jump.check()}>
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
          (summary.error || state.kind === 'failed') && (
            <>
              {t(locale, 'app.history.failed')}
              <PanelButton onClick={() => jump.change()}>
                {t(locale, 'app.history.reload')}
              </PanelButton>
            </>
          )
        )}
        {state.kind === 'confirm' && (
          <>
            <strong>{action(state.plan.direction, state.plan.count)}</strong>
            <p>
              {tf(locale, 'app.history.confirm', {
                names: new Intl.ListFormat(locale).format(state.plan.scopes.map(name)),
              })}
            </p>
            <div className="desktop-history-actions">
              <PanelButton variant="choice" onClick={jump.cancel}>
                {t(locale, 'app.history.cancel')}
              </PanelButton>
              <PanelButton variant="primary" onClick={() => void jump.confirm()}>
                {action(state.plan.direction, state.plan.count)}
              </PanelButton>
            </div>
          </>
        )}
        {state.kind === 'blocked' && (
          <>
            <strong>
              {state.block.reason === 'shared'
                ? tf(locale, 'app.history.blocked', { name: name(state.block.scopeId) })
                : t(locale, `app.history.${state.block.reason}`)}
            </strong>
            {state.block.safeSteps > 0 && (
              <p>{action(state.plan.direction, state.block.safeSteps)}</p>
            )}
            {state.drop && <p>{t(locale, 'app.history.dropWarning')}</p>}
            <div className="desktop-history-actions">
              <PanelButton variant="choice" onClick={jump.cancel}>
                {t(locale, 'app.history.cancel')}
              </PanelButton>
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
                <PanelButton variant="danger" onClick={jump.drop}>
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
