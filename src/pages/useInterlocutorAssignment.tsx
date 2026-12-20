import { conflictScreen, selectedLocations } from './interlocutorConflictRows';
import { InterlocutorConflictPanel } from './InterlocutorConflictPanel';
import { useToast } from '../contexts/ToastContext';
import { useEffect, useRef, useState } from 'react';
import { createDesktopClient, EDIT_OUTCOME_UNKNOWN } from '../app/desktopProjectReadPageAccess';
import type { AssignmentChange, AssignmentUnit } from '../desktop/speakerAssignmentBasis';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, type Locale } from '../i18n';
import {
  assignmentConflicts,
  assignmentSelection,
  type AssignmentInput,
} from './desktopRecipients';
import { viewFailure } from './desktopTranscriptionViewHost';
import { InterlocutorConflictDialog, type ConflictScreen } from './InterlocutorConflictDialog';

type Location = { id: string; startTime: number; endTime: number };
type Input = AssignmentInput & {
  sessionId: string | null;
  desktopCall: DesktopReadHost['desktopCall'] | undefined;
  locale: Locale;
  viewScope?: string;
  refresh: () => Promise<unknown>;
  selectUnit?: (row: Location) => void;
  selectUnits?: (rows: readonly Location[]) => void;
};
type Edit = NonNullable<ReturnType<typeof assignmentSelection>>;
type Action = {
  source: Input;
  change: AssignmentChange | null;
  edit: Edit;
  op: string;
  finish: (result: boolean | AssignmentUnit[]) => void;
  rows?: AssignmentUnit[];
  screen: ConflictScreen;
  resume: (() => void) | undefined;
  dismiss: (() => void) | undefined;
};
export function useInterlocutorAssignment(input: Input) {
  const toast = useToast();
  const live = useRef(input);
  live.current = input;
  const mounted = useRef(false);
  const active = useRef<Action | null>(null);
  const [batch, setBatch] = useState<{ action: Action; index: number } | null>(null);
  const [screen, show] = useState<ConflictScreen | null>(null);
  const { sessionId, manuscriptId, viewScope, locale } = input;
  function current() {
    const now = live.current;
    return (
      mounted.current &&
      now.sessionId === sessionId &&
      now.manuscriptId === manuscriptId &&
      now.viewScope === viewScope
    );
  }
  useEffect(() => {
    mounted.current = true;
    setBatch(null);
    show(null);
    return () => {
      mounted.current = false;
      active.current?.finish(false);
      active.current = null;
    };
  }, [sessionId, manuscriptId, viewScope]);
  function close(ok = false) {
    const a = active.current;
    if (!a || !current()) return;
    active.current = null;
    show(null);
    const prompted = a.screen.status || a.screen.rows.length;
    if (prompted && (!ok || (a.change && 'recipientIds' in a.change))) a.resume?.();
    a.finish(ok && Array.isArray(a.rows) ? a.rows : ok);
  }
  function render(a: Action, next: ConflictScreen) {
    a.dismiss?.();
    a.dismiss = undefined;
    a.screen = next;
    show(next);
  }
  function locate(index: number) {
    const a = active.current;
    if (!a || !current()) return;
    const row = a.screen.rows[index];
    if (!row) return;
    active.current = null;
    show(null);
    setBatch({ action: a, index });
    live.current.selectUnit?.(row);
    a.finish(false);
  }
  async function stale(dismiss?: () => void) {
    dismiss?.();
    show(null);
    setBatch(null);
    toast.showToast(t(locale, 'app.desktopTranscription.speakerAssignmentStale'), 'error');
    try {
      await live.current.refresh();
    } catch {
      if (current())
        toast.showToast(t(locale, 'app.desktopTranscription.layerActionFailed'), 'error');
    }
  }
  async function send(a: Action, confirm: boolean) {
    const source = a.source;
    if (!source.desktopCall || !sessionId || !current() || active.current !== a) return;
    const { status } = a.screen;
    if (status === 'waiting') return;
    const api = createDesktopClient({ desktopCall: source.desktopCall });
    const change = confirm && a.change ? { ...a.change, confirm: true as const } : a.change;
    const update = (status: ConflictScreen['status'], reason?: string) =>
      render(a, { ...a.screen, status, reason });
    const valid = () => active.current === a && current();
    if (confirm && !status) a.op = crypto.randomUUID();
    if (confirm || status) update('waiting');
    let committed = status === 'refresh';
    try {
      const edit = a.edit;
      if (status === 'unknown') {
        const receipt = await api.inspectSpeakerEdit(sessionId, {
          operationId: a.op,
          kind: change ? 'assign' : 'clearSpeaker',
          payload: { ...edit, ...change },
        });
        if (!valid()) return;
        if (receipt.status === 'not-submitted') return update('failed');
        if (receipt.status !== 'committed') return update('unknown');
        if (Array.isArray(receipt.result)) a.rows = receipt.result;
      } else if (!committed) {
        if (change) a.rows = await api.assignSpeaker(sessionId, { ...edit, ...change }, a.op);
        else a.rows = await api.clearSpeaker(sessionId, edit, a.op);
      }
      committed = true;
      if (!valid()) return;
      await live.current.refresh();
      if (!valid()) return;
      close(true);
    } catch (error) {
      if (!valid()) return;
      const message = error instanceof Error ? error.message : '';
      if (committed) return update('refresh');
      if (status === 'unknown' || message === EDIT_OUTCOME_UNKNOWN) return update('unknown');
      if (/stale|is missing/.test(message)) {
        a.resume = undefined;
        await stale(a.dismiss);
        if (valid()) close();
        return;
      }
      if (message.includes('speaker recipient conflict') && !confirm) {
        const next = conflictScreen(a);
        if (next) return render(a, next);
      }
      const key = message.includes('same speaker intervals overlap')
        ? 'app.desktopTranscription.speakerOverlap'
        : 'app.interlocutor.failed';
      update('failed', viewFailure(error, t(locale, key)));
    }
  }
  function apply(
    id: string,
    ids: readonly string[],
    change: AssignmentChange | null,
    prepared = false,
    resume?: () => void,
    dismiss?: () => void,
    review = false,
  ) {
    return new Promise<boolean | AssignmentUnit[]>((finish) => {
      if (!current() || active.current || !sessionId || !input.desktopCall) return finish(false);
      let edit;
      try {
        edit = assignmentSelection(input, id, ids, change);
      } catch {
        edit = undefined;
      }
      if (!edit) {
        void stale(dismiss).then(() => finish(false));
        return;
      }
      const a: Action = {
        source: input,
        resume,
        dismiss,
        edit,
        change,
        op: crypto.randomUUID(),
        finish,
        screen: { rows: [], personId: null, speaker: false, total: edit.unitIds.length },
      };
      active.current = a;
      function go() {
        if ((active.current && active.current !== a) || !current()) return finish(false);
        active.current = a;
        if (review) {
          const next = conflictScreen(a);
          if (next) render(a, next);
          else close();
          return;
        }
        void send(a, false);
      }
      if (!prepared && input.beforeMetadata) {
        let called = false;
        input.beforeMetadata(ids, () => {
          called = true;
          go();
        });
        if (!called) {
          active.current = null;
          finish(false);
        }
      } else go();
    });
  }
  function panel() {
    if (!batch || !batch.action.change) return null;
    const { action, index } = batch;
    const change = batch.action.change;
    const pending = new Map(
      assignmentConflicts(input, action.edit.unitIds, change).map((row) => [row.id, row]),
    );
    const rows = action.screen.rows.map((row) => ({
      ...row,
      ...pending.get(row.id),
      resolved: !pending.has(row.id),
    }));
    const move = (i: number) => {
      if (active.current || !current()) return;
      const row = rows[i];
      if (row) {
        setBatch({ action, index: i });
        input.selectUnit?.(row);
      }
    };
    return (
      <InterlocutorConflictPanel
        input={input}
        locale={locale}
        current={index}
        rows={rows}
        locate={move}
        review={(i) => {
          const row = rows[i];
          if (!row || row.resolved) return;
          move(i);
          void apply(row.id, [row.id], change, false, undefined, undefined, true);
        }}
        close={() => {
          if (active.current || !current()) return;
          setBatch(null);
          const original = selectedLocations(input, action.edit.unitIds);
          if (original.length !== action.edit.unitIds.length) return;
          input.selectUnits?.(original);
          action.resume?.();
        }}
      />
    );
  }
  return {
    conflictPanel: panel(),
    apply,
    dialog: screen ? (
      <InterlocutorConflictDialog
        locale={locale}
        screen={screen}
        people={input.speakers}
        close={() => close()}
        locate={locate}
        submit={() => {
          const a = active.current;
          if (a) void send(a, !!a.screen.rows.length);
        }}
      />
    ) : null,
  };
}
