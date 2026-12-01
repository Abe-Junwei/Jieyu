import { viewFailure } from './desktopTranscriptionViewHost';
import { featureFlags } from '../ai/config/featureFlags';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { useToast } from '../contexts/ToastContext';
import { t, tf, type Locale } from '../i18n';
import { ModalPanel } from '../components/ui/ModalPanel';
import { speakerMenuOrder } from './desktopSpeakerLanes';
import { segmentMenuTargets } from './desktopTranscriptionSegmentMenu';

interface Input {
  locale: Locale;
  sessionId: string | null;
  manuscriptId: string | null;
  desktopCall: DesktopReadHost['desktopCall'] | undefined;
  selectedUnitIds: readonly string[];
  filterIds?: readonly (string | null)[] | null;
  layers: readonly {
    units: readonly { id: string; speakerId: string | null; updatedAt: string }[];
  }[];
  refresh: () => Promise<unknown>;
}

/** Directory and assignment share scope; a late reply cannot close a new manuscript's dialog. */
export function useDesktopTranscriptionSpeakerController(input: Input) {
  const live = useRef(input);
  live.current = input;
  const [speakers, setSpeakers] = useState<{ id: string; name: string }[]>([]);
  const [request, setRequest] = useState<{
    sessionId: string;
    manuscriptId: string;
    unitIds: string[];
    operationId: string;
  } | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const { sessionId, manuscriptId, desktopCall, locale } = input;
  useEffect(() => {
    let cancelled = false;
    setRequest(null);
    setName('');
    setSpeakers([]);
    if (featureFlags.desktopTranscriptionBatchEditingEnabled && sessionId && desktopCall) {
      void desktopCall(sessionId, 'speakers.list', {})
        .then((result) => {
          if (!cancelled) setSpeakers(result as { id: string; name: string }[]);
        })
        .catch(() => {
          if (!cancelled)
            toast.showToast(t(locale, 'app.desktopTranscription.layerActionFailed'), 'error');
        });
    }
    return () => {
      cancelled = true;
    };
  }, [sessionId, manuscriptId, desktopCall, locale, toast]);

  function targets(unitId: string) {
    const now = live.current;
    const row = now.layers.find((layer) => layer.units.some((unit) => unit.id === unitId));
    return segmentMenuTargets(
      unitId,
      now.selectedUnitIds,
      (row?.units ?? []).map((unit) => unit.id),
    );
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
    const unitIds = [...(frozenIds ?? targets(unitId))];
    if (
      unitIds.length === 0 ||
      !unitIds.every((id) => now.layers.some((layer) => layer.units.some((unit) => unit.id === id)))
    )
      return;
    try {
      if (speakerId === null) await api.clearSpeaker(now.sessionId, { unitIds });
      else await api.assignSpeaker(now.sessionId, { unitIds, speakerId });
      if (
        live.current.sessionId === now.sessionId &&
        live.current.manuscriptId === now.manuscriptId
      ) {
        await live.current.refresh();
        if (
          now.filterIds &&
          now.filterIds === live.current.filterIds &&
          !now.filterIds.includes(speakerId)
        )
          toast.showToast(
            t(now.locale, 'app.desktopTranscription.speakerFilterAssigned'),
            'success',
          );
      }
    } catch (error) {
      toast.showToast(
        viewFailure(
          error,
          t(
            now.locale,
            error instanceof Error && error.message.includes('same speaker intervals overlap')
              ? 'app.desktopTranscription.speakerOverlap'
              : 'app.desktopTranscription.layerActionFailed',
          ),
        ),
        'error',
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
    const unitIds = [...(frozenIds ?? targets(unitId))];
    if (unitIds.length === 0) return;
    setName('');
    setRequest({
      sessionId: now.sessionId,
      manuscriptId: now.manuscriptId,
      unitIds,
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
      open.manuscriptId !== now.manuscriptId
    )
      return;
    setBusy(true);
    try {
      const made = await createDesktopClient({
        desktopCall: now.desktopCall,
      }).createAndAssignSpeaker(open.sessionId, {
        name: name.trim(),
        unitIds: open.unitIds,
        operationId: open.operationId,
      });
      if (
        live.current.sessionId !== open.sessionId ||
        live.current.manuscriptId !== open.manuscriptId
      )
        return;
      setSpeakers((rows) => [...rows, { id: made.speaker.id, name: made.speaker.name }]);
      setRequest(null);
      await live.current.refresh();
      if (
        now.filterIds &&
        now.filterIds === live.current.filterIds &&
        !now.filterIds.includes(made.speaker.id)
      )
        toast.showToast(t(now.locale, 'app.desktopTranscription.speakerFilterAssigned'), 'success');
    } catch (error) {
      toast.showToast(
        viewFailure(error, t(now.locale, 'app.desktopTranscription.layerActionFailed')),
        'error',
      );
    } finally {
      setBusy(false);
    }
  }
  const menu = useMemo(
    () =>
      speakerMenuOrder(
        speakers,
        input.layers.flatMap((layer) => [...layer.units]),
      ),
    [speakers, input.layers],
  );
  return {
    menu,
    assign: (unitId: string, speakerId: string, unitIds?: readonly string[]) => {
      void run(unitId, speakerId, unitIds);
    },
    clear: (unitId: string, unitIds?: readonly string[]) => {
      void run(unitId, null, unitIds);
    },
    newSpeaker: requestNew,
    nameOf: (id: string | null) => speakers.find((speaker) => speaker.id === id)?.name ?? '',
    dialog:
      request === null ? null : (
        <ModalPanel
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
              <button
                className="btn"
                type="button"
                disabled={busy}
                onClick={() => setRequest(null)}
              >
                {t(input.locale, 'app.desktopTranscription.cancel')}
              </button>
              <button
                className="btn btn-primary"
                type="button"
                disabled={busy || !name.trim()}
                onClick={() => {
                  void create();
                }}
              >
                {t(input.locale, 'app.desktopTranscription.createAndAssign')}
              </button>
            </>
          }
        >
          <label>
            {t(input.locale, 'app.desktopTranscription.speakerName')}
            <input
              className="panel-input"
              autoFocus
              value={name}
              disabled={busy}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
        </ModalPanel>
      ),
  };
}
