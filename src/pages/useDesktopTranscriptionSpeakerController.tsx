import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { viewFailure } from './desktopTranscriptionViewHost';
import { featureFlags } from '../ai/config/featureFlags';
import { useEffect, useRef, useState } from 'react';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { useToast } from '../contexts/ToastContext';
import { t, tf, type Locale } from '../i18n';
import { ModalPanel } from '../components/ui/ModalPanel';
import { speakerAssignmentBasis, type AssignmentSpeaker } from '../desktop/speakerAssignmentBasis';
import { segmentMenuTargets } from './desktopTranscriptionSegmentMenu';

interface Input {
  locale: Locale;
  sessionId: string | null;
  manuscriptId: string | null;
  desktopCall: DesktopReadHost['desktopCall'] | undefined;
  selectedUnitIds: readonly string[];
  viewScope?: string;
  speakers: readonly AssignmentSpeaker[];
  layers: readonly {
    id: string;
    units: readonly {
      id: string;
      layerId?: string;
      parentUnitId?: string | null;
      speakerId: string | null;
      updatedAt: string;
    }[];
  }[];
  refresh: () => Promise<unknown>;
}

/** Directory and assignment share scope; a late reply cannot close a new manuscript's dialog. */
export function useDesktopTranscriptionSpeakerController(input: Input) {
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
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const { sessionId, manuscriptId, viewScope } = input;
  useEffect(() => {
    setRequest(null);
    setName('');
  }, [sessionId, manuscriptId, viewScope]);

  function selection(
    unitId: string,
    frozenIds: readonly string[] | undefined,
    speakerId: string | null,
  ) {
    if (!manuscriptId || live.current.viewScope !== viewScope) return;
    const layer = input.layers.find((row) => row.units.some((unit) => unit.id === unitId));
    const unitIds = segmentMenuTargets(
      unitId,
      featureFlags.desktopTranscriptionBatchEditingEnabled
        ? (frozenIds ?? input.selectedUnitIds)
        : [unitId],
      layer?.units.map((unit) => unit.id) ?? [],
    );
    const speaker = input.speakers.find((person) => person.id === speakerId);
    if (!unitIds.length || (speakerId !== null && !speaker)) return;
    const units = input.layers.flatMap((row) =>
      row.units.map((unit) => ({
        id: unit.id,
        layerId: unit.layerId ?? row.id,
        parentUnitId: unit.parentUnitId ?? null,
        speakerId: unit.speakerId,
        updatedAt: unit.updatedAt,
      })),
    );
    try {
      return {
        unitIds,
        assignmentBasis: speakerAssignmentBasis(manuscriptId, unitIds, units, speaker),
      };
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

  async function run(unitId: string, speakerId: string | null, frozenIds?: readonly string[]) {
    const now = live.current;
    if (
      !now.sessionId ||
      !now.desktopCall ||
      now.sessionId !== sessionId ||
      now.manuscriptId !== manuscriptId
    )
      return;
    const api = createDesktopClient({ desktopCall: now.desktopCall });
    const edit = selection(unitId, frozenIds, speakerId);
    if (!edit) return;
    try {
      if (speakerId === null) await api.clearSpeaker(now.sessionId, edit);
      else await api.assignSpeaker(now.sessionId, { ...edit, speakerId });
      if (
        live.current.sessionId === now.sessionId &&
        live.current.manuscriptId === now.manuscriptId
      ) {
        await live.current.refresh();
      }
    } catch (error) {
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
  return {
    assign: (unitId: string, speakerId: string, unitIds?: readonly string[]) => {
      void run(unitId, speakerId, unitIds);
    },
    clear: (unitId: string, unitIds?: readonly string[]) => {
      void run(unitId, null, unitIds);
    },
    newSpeaker: requestNew,
    dialog:
      request === null ? null : (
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
      ),
  };
}
