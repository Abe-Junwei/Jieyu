import { useLayoutEffect, useRef, useState } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { useToast } from '../contexts/ToastContext';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { useLatest } from '../hooks/ui/useLatest';
import { t, useLocale } from '../i18n';
import { DesktopHistoryEntry } from './DesktopHistoryEntry';
import { openEdgeCall, runEdgeStack } from './desktopTranscriptionEdgeSession';
import type { HistoryGate } from './desktopTranscriptionLaneProps';
import type { useDesktopProjectReadController } from './useDesktopProjectReadController';

type Apply = Parameters<Parameters<HistoryGate>[0]>[0];
type Direction = 'undo' | 'redo';
type Attempt = {
  sessionId: string;
  manuscriptId: string;
  action: Direction;
  id: string;
  apply: Apply;
};
type Recovery = Attempt & { kind: 'unknown' | 'refresh' };

export function useTranscriptionHistory({
  read,
  host,
  playback,
  leave,
  disabled,
  saving = false,
  blockUndo,
}: {
  read: Pick<
    ReturnType<typeof useDesktopProjectReadController>,
    'sessionId' | 'model' | 'historyManuscriptId' | 'refresh'
  > & { notes?: unknown };
  host: DesktopReadHost | null;
  playback: { isPlaying: boolean; togglePlayback: () => void };
  leave: (go: () => void) => void;
  disabled: boolean;
  saving?: boolean;
  blockUndo: boolean;
}) {
  const locale = useLocale();
  const { showToast } = useToast();
  const gate = useRef<HistoryGate | null>(null);
  const pending = useRef(false);
  // A distinct shortcut after a committed edit may arrive before the view finishes
  // reloading. Never queue during a write, across scopes, or after a read failure.
  const afterCommit = useRef<{ ticket: number; next?: Direction } | null>(null);
  const [busy, setBusy] = useState(false);
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const generation = useRef(0);
  const sessionId = read.sessionId;
  const manuscriptId = read.model?.manuscriptId ?? read.historyManuscriptId;
  const issue = recovery?.sessionId === sessionId ? recovery : null;
  const active = useLatest({
    sessionId,
    manuscriptId,
    disabled,
    saving,
    issue,
    blockUndo,
    playback,
  });
  useLayoutEffect(
    () => () => {
      generation.current++;
    },
    [sessionId, manuscriptId],
  );
  const restore = async (attempt: Attempt) => {
    if (active.current.sessionId !== attempt.sessionId) return false;
    if (active.current.manuscriptId === attempt.manuscriptId) attempt.apply(attempt.action, 'done');
    const ok = await emitDesktopDomainEvent({
      type: 'history.moved',
      sessionId: attempt.sessionId,
    });
    try {
      await read.refresh();
      if (ok) {
        setRecovery(null);
        return true;
      }
    } catch {
      /* Retry only the read after a confirmed write. */
    }
    setRecovery({ ...attempt, kind: 'refresh' });
    return false;
  };
  const execute = async (attempt: Attempt, check?: Recovery['kind']) => {
    const { sessionId, manuscriptId, id, action, apply } = attempt;
    const call = openEdgeCall(sessionId, host?.desktopCall);
    if (!call || pending.current || active.current.sessionId !== sessionId) return;
    pending.current = true;
    setBusy(true);
    let restored = false;
    try {
      if (check === 'refresh') {
        await restore(attempt);
        return;
      }
      if (check === 'unknown') {
        const result = await call.api.inspectManuscriptStep(sessionId, action, manuscriptId, id);
        if (result.status === 'committed') {
          await restore(attempt);
          return;
        }
        if (result.status === 'not-submitted') {
          setRecovery(null);
          showToast(t(locale, 'app.history.failed'), 'error');
        }
        return;
      }
      const result = await runEdgeStack(call, manuscriptId, action, id);
      if (result === 'unknown') setRecovery({ ...attempt, kind: 'unknown' });
      else if (result === 'done') {
        afterCommit.current = { ticket: generation.current };
        restored = await restore(attempt);
      } else if (
        active.current.sessionId === sessionId &&
        active.current.manuscriptId === manuscriptId
      )
        apply(action, result);
    } catch {
      if (active.current.sessionId === sessionId)
        showToast(t(locale, 'app.history.unknown'), 'warning', 0);
    } finally {
      const queued = afterCommit.current;
      afterCommit.current = null;
      pending.current = false;
      setBusy(false);
      if (
        restored &&
        queued?.next &&
        queued.ticket === generation.current &&
        active.current.sessionId === sessionId &&
        active.current.manuscriptId === manuscriptId
      )
        latestStep.current(queued.next);
    }
  };
  // Both keyboard and toolbar wait for the same editor, point label and time-field guards.
  // A successful leave can resolve before React commits the enabled toolbar.
  const resume = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    if (saving) return;
    const run = resume.current;
    resume.current = null;
    run?.();
  }, [saving]);
  const prepare = (go: (apply: Apply) => void, action?: Direction) => {
    const canRun = () =>
      !pending.current &&
      !active.current.saving &&
      !active.current.disabled &&
      !active.current.issue &&
      !(action === 'undo' && active.current.blockUndo) &&
      !document.querySelector('[role="dialog"],[role="alertdialog"]');
    if (!canRun()) return;
    const ticket = ++generation.current;
    const proceed = () => {
      if (ticket !== generation.current || !canRun()) return;
      gate.current?.((apply) => {
        if (ticket !== generation.current || !canRun()) return;
        const player = active.current.playback;
        if (player.isPlaying) player.togglePlayback();
        go(apply);
      });
    };
    leave(() => {
      if (ticket !== generation.current) return;
      if (active.current.saving) resume.current = proceed;
      else proceed();
    });
  };
  const step = (action: Direction) => {
    if (!sessionId || !manuscriptId) return;
    prepare(
      (apply) => void execute({ sessionId, manuscriptId, action, id: crypto.randomUUID(), apply }),
      action,
    );
  };
  const latestStep = useLatest(step);
  const shortcut = (action: Direction) => {
    if (afterCommit.current) {
      if (!disabled && !saving && !issue && !(blockUndo && action === 'undo'))
        afterCommit.current.next ??= action;
      return;
    }
    step(action);
  };
  const toolbar =
    featureFlags.desktopOperationHistoryV1Enabled && sessionId && manuscriptId && host ? (
      <DesktopHistoryEntry
        key={sessionId}
        host={host}
        sessionId={sessionId}
        scopeId={`manuscript/${manuscriptId}`}
        notesVersion={read.notes}
        disabled={saving || disabled || busy || !!issue}
        version={read.model}
        blockUndo={blockUndo}
        prepare={prepare}
        step={step}
        refresh={read.refresh}
      />
    ) : null;
  const recoveryDialog = issue && (
    <ModalPanel
      isOpen
      hideCloseButton
      onClose={() => {}}
      title={t(locale, 'app.history.title')}
      className="desktop-creation-dialog"
      titleClassName="creation-dialog-title"
      headerClassName="creation-dialog-header"
      bodyClassName="creation-dialog-body"
      footerClassName="creation-dialog-footer"
      footer={
        <PanelButton disabled={busy} onClick={() => void execute(issue, issue.kind)}>
          {t(locale, issue.kind === 'unknown' ? 'app.history.check' : 'app.history.reload')}
        </PanelButton>
      }
    >
      <p>{t(locale, issue.kind === 'unknown' ? 'app.history.unknown' : 'app.history.refresh')}</p>
    </ModalPanel>
  );
  return { toolbar, step: shortcut, gate, recovery: recoveryDialog };
}
