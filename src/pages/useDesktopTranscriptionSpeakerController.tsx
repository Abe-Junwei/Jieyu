import { useInterlocutorAssignment } from './useInterlocutorAssignment';
import { featureFlags } from '../ai/config/featureFlags';
import { DesktopUnitRecordDialog, type ParticipantPrompt } from './DesktopUnitRecordDialog';
import {
  assignmentConflicts,
  assignmentSelection,
  recipientMenu,
  type AssignmentInput,
} from './desktopRecipients';
import type { AssignmentChange } from '../desktop/speakerAssignmentBasis';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { viewFailure } from './desktopTranscriptionViewHost';
import { useEffect, useRef, useState } from 'react';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { useToast } from '../contexts/ToastContext';
import { t, tf, type Locale } from '../i18n';
import { ModalPanel } from '../components/ui/ModalPanel';

interface Input extends AssignmentInput {
  locale: Locale;
  sessionId: string | null;
  desktopCall: DesktopReadHost['desktopCall'] | undefined;
  viewScope?: string;
  selectUnits?: (rows: readonly { id: string; startTime: number; endTime: number }[]) => void;
  selectUnit?: (unit: { id: string; startTime: number; endTime: number }) => void;
  refresh: () => Promise<unknown>;
}

/** Directory and assignment share scope; a late reply cannot close a new manuscript's dialog. */
export function useDesktopTranscriptionSpeakerController(input: Input) {
  const assignment = useInterlocutorAssignment(input);
  const live = useRef(input);
  live.current = input;

  const [request, setRequest] = useState<{
    sessionId: string;
    manuscriptId: string;
    unitIds: string[];
    operationId: string;
    assignmentBasis: string;
    viewScope: string | undefined;
  } | null>(null);
  const [prompt, setPrompt] = useState<ParticipantPrompt | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const { sessionId, manuscriptId, viewScope } = input;
  useEffect(() => {
    setPrompt(null);
    setRequest(null);
    setName('');
  }, [sessionId, manuscriptId, viewScope]);

  function selection(
    unitId: string,
    frozenIds: readonly string[] | undefined,
    change: AssignmentChange | null,
  ) {
    if (!manuscriptId || live.current.viewScope !== viewScope) return;
    try {
      return assignmentSelection(input, unitId, frozenIds, change);
    } catch (error) {
      failure(error, t(input.locale, 'app.desktopTranscription.layerActionFailed'));
      return undefined;
    }
  }

  function failure(error: unknown, fallback: string) {
    const current = live.current;
    if (
      current.sessionId !== sessionId ||
      current.manuscriptId !== manuscriptId ||
      current.viewScope !== viewScope
    )
      return;
    if (
      error instanceof Error &&
      /speaker assignment is stale|speaker is missing|unit is missing/.test(error.message)
    ) {
      toast.showToast(t(input.locale, 'app.desktopTranscription.speakerAssignmentStale'), 'error');
      void current.refresh().catch(() => {
        if (live.current.viewScope === viewScope)
          toast.showToast(t(input.locale, 'app.desktopTranscription.layerActionFailed'), 'error');
      });
      return;
    }
    toast.showToast(viewFailure(error, fallback), 'error');
  }

  async function run(
    unitId: string,
    change: AssignmentChange | null,
    frozenIds?: readonly string[],
  ) {
    const now = live.current;
    if (
      !now.sessionId ||
      !now.desktopCall ||
      now.sessionId !== sessionId ||
      now.manuscriptId !== manuscriptId
    )
      return;
    setPrompt(null);
    if (featureFlags.desktopInterlocutorsEnabled) {
      await assignment.apply(unitId, frozenIds ?? input.selectedUnitIds, change, true);
      return;
    }
    const api = createDesktopClient({ desktopCall: now.desktopCall });
    const edit = selection(unitId, frozenIds, change);
    if (!edit) return;
    try {
      if (change === null) await api.clearSpeaker(now.sessionId, edit);
      else await api.assignSpeaker(now.sessionId, { ...edit, ...change });
      if (
        live.current.sessionId === now.sessionId &&
        live.current.manuscriptId === now.manuscriptId
      ) {
        await live.current.refresh();
      }
    } catch (error) {
      if (
        change &&
        error instanceof Error &&
        error.message.includes('speaker recipient conflict')
      ) {
        if (
          live.current.sessionId !== sessionId ||
          live.current.manuscriptId !== manuscriptId ||
          live.current.viewScope !== viewScope
        )
          return;
        if (edit.unitIds.length === 1 && !change.confirm)
          setPrompt({
            speaker: 'speakerId' in change,
            confirm: () => void run(unitId, { ...change, confirm: true }, edit.unitIds),
          });
        else {
          const conflicts = assignmentConflicts(input, edit.unitIds, change);
          if (conflicts.length > 0)
            setPrompt({
              conflicts,
              locate: (row) => {
                setPrompt(null);
                live.current.selectUnit?.(row);
              },
            });
          else failure(error, t(now.locale, 'app.desktopTranscription.speakerAssignmentStale'));
        }
        return;
      }
      failure(
        error,
        t(
          now.locale,
          error instanceof Error && error.message.includes('same speaker intervals overlap')
            ? 'app.desktopTranscription.speakerOverlap'
            : 'app.desktopTranscription.layerActionFailed',
        ),
      );
    }
  }
  function requestNew(unitId: string, frozenIds?: readonly string[]) {
    const now = live.current;
    if (
      !now.sessionId ||
      !now.manuscriptId ||
      now.sessionId !== sessionId ||
      now.manuscriptId !== manuscriptId
    )
      return;
    const edit = selection(unitId, frozenIds, null);
    if (!edit) return;
    setName('');
    setRequest({
      sessionId: now.sessionId,
      manuscriptId: now.manuscriptId,
      ...edit,
      viewScope,
      operationId: crypto.randomUUID(),
    });
  }
  async function create() {
    const open = request;
    const now = live.current;
    if (
      !open ||
      !now.desktopCall ||
      busy ||
      !name.trim() ||
      open.sessionId !== now.sessionId ||
      open.viewScope !== now.viewScope ||
      open.manuscriptId !== now.manuscriptId
    )
      return;
    setBusy(true);
    try {
      await createDesktopClient({
        desktopCall: now.desktopCall,
      }).createAndAssignSpeaker(open.sessionId, {
        name: name.trim(),
        unitIds: open.unitIds,
        assignmentBasis: open.assignmentBasis,
        operationId: open.operationId,
      });
      if (
        live.current.sessionId !== open.sessionId ||
        live.current.viewScope !== open.viewScope ||
        live.current.manuscriptId !== open.manuscriptId
      )
        return;
      setRequest(null);
      await live.current.refresh();
    } catch (error) {
      failure(error, t(now.locale, 'app.desktopTranscription.layerActionFailed'));
    } finally {
      setBusy(false);
    }
  }
  function recipients(id: string, ids: readonly string[]) {
    const menu = recipientMenu(ids, input.layers, (change) => {
      const go = () => void run(id, change, ids);
      if (input.beforeMetadata) input.beforeMetadata(ids, go);
      else go();
    });
    if (featureFlags.desktopInterlocutorsEnabled)
      menu.apply = (change, resume, dismiss) =>
        assignment.apply(id, ids, change, false, resume, dismiss);
    return menu;
  }
  return {
    recipients,
    conflictPanel: assignment.conflictPanel,
    showRecipients: (id: string) => setPrompt({ menu: recipients(id, [id]) }),
    assign: (unitId: string, speakerId: string, unitIds?: readonly string[]) => {
      void run(unitId, { speakerId }, unitIds);
    },
    clear: (unitId: string, unitIds?: readonly string[]) => {
      void run(unitId, null, unitIds);
    },
    newSpeaker: requestNew,
    dialog:
      assignment.dialog ??
      (prompt ? (
        <DesktopUnitRecordDialog
          prompt={prompt}
          locale={input.locale}
          onClose={() => setPrompt(null)}
          people={input.speakers.map((p) => ({ id: p.id, name: p.name ?? '' }))}
        />
      ) : request === null ? null : (
        <ModalPanel
          hideCloseButton
          isOpen
          compact
          bodyClassName="desktop-tx-orthography-form panel-design-match-content"
          title={tf(input.locale, 'app.desktopTranscription.newSpeakerAssign', {
            count: request.unitIds.length,
          })}
          onClose={() => {
            if (!busy) setRequest(null);
          }}
          footer={
            <>
              <PanelButton type="button" disabled={busy} onClick={() => setRequest(null)}>
                {t(input.locale, 'app.desktopTranscription.cancel')}
              </PanelButton>
              <PanelButton
                variant="primary"
                type="button"
                disabled={busy || !name.trim()}
                onClick={() => {
                  void create();
                }}
              >
                {t(input.locale, 'app.desktopTranscription.createAndAssign')}
              </PanelButton>
            </>
          }
        >
          <FormField label={t(input.locale, 'app.desktopTranscription.speakerName')}>
            <input
              className="panel-input"
              autoFocus
              value={name}
              disabled={busy}
              onChange={(event) => setName(event.target.value)}
            />
          </FormField>
        </ModalPanel>
      )),
  };
}
