import { useRef, useState } from 'react';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import { useToast } from '../contexts/ToastContext';
import { t, tf, type Locale } from '../i18n';
import { formatPlaybackTime, type DesktopPlaybackUnit } from './desktopPlaybackPreferences';
import type { TimeEdge } from './desktopTranscriptionEdge';
import { edgeNotice } from './desktopTranscriptionEdgeView';
import { edgeFailureMessage } from './desktopTranscriptionEdgeSession';

type Model = { manuscriptId: string | null } | null | undefined;

export type VideoFrameEdit = {
  unitId: string;
  scopeKey: string;
  revision: object | null;
  check: (time: number) => Promise<Record<TimeEdge, boolean>>;
  move: (edge: TimeEdge, time: number) => void;
};

export function useDesktopVideoFrameEdit({
  sessionId,
  scopeKey,
  model,
  desktopCall,
  locale,
  refresh,
  leave,
  alignmentPending,
}: {
  sessionId: string | null;
  scopeKey: string;
  model: Model;
  desktopCall: ((sessionId: string, method: string, args: unknown) => Promise<unknown>) | undefined;
  locale: Locale;
  refresh: () => Promise<unknown>;
  leave: (go: () => void) => void;
  alignmentPending: boolean;
}) {
  const frameTarget = useRef<{ unitId: string; scopeKey: string; model: Model } | null>(null);
  const frameBusy = useRef(false);
  const [frameSaving, setFrameSaving] = useState(false);
  const live = useRef({ scopeKey });
  live.current = { scopeKey };
  const toast = useToast();
  function frameEdit(
    unit: DesktopPlaybackUnit | null,
    selectedIds: readonly string[],
    blocked: boolean,
  ) {
    const manuscriptId = model?.manuscriptId;
    const available =
      !blocked &&
      !alignmentPending &&
      !frameSaving &&
      selectedIds.length === 1 &&
      unit !== null &&
      unit.id === selectedIds[0] &&
      unit.startMs != null &&
      unit.endMs != null &&
      sessionId !== null &&
      !!manuscriptId &&
      !!desktopCall;
    frameTarget.current = available ? { unitId: unit.id, scopeKey, model } : null;
    if (!available || !unit || !sessionId || !manuscriptId || !desktopCall) return undefined;
    const call = createDesktopClient({ desktopCall });
    const move = (edge: TimeEdge, time: number) => {
      if ((edge === 'start' ? unit.startMs : unit.endMs) === time) return;
      leave(() => {
        if (
          frameBusy.current ||
          frameTarget.current?.unitId !== unit.id ||
          frameTarget.current.scopeKey !== scopeKey ||
          frameTarget.current.model !== model
        )
          return;
        const operationId = crypto.randomUUID();
        const scopeId = `manuscript/${manuscriptId}` as const;
        frameBusy.current = true;
        setFrameSaving(true);
        void (async () => {
          try {
            await call.moveUnitEdge(sessionId, { unitId: unit.id, edge, time }, operationId);
            if (live.current.scopeKey !== scopeKey) return;
            const history = await call.getHistory(sessionId, scopeId).catch(() => null);
            if (live.current.scopeKey !== scopeKey) return;
            const top = history?.undo.at(-1);
            const key = 'video-frame-edge';
            const action =
              history && top?.operationIds.includes(operationId) && top.scopeIds.length === 1
                ? {
                    actionLabel: t(locale, 'transcription.toolbar.undo'),
                    onAction: () => {
                      toast.dismissToast(key);
                      if (live.current.scopeKey !== scopeKey) return;
                      void call
                        .undoHistory(sessionId, {
                          scopeId,
                          frameId: top.frameId,
                          revisions: { [scopeId]: history.revision },
                        })
                        .then(() => refresh())
                        .catch((error: unknown) => {
                          toast.showToast(
                            edgeFailureMessage(error, time, (kind, at) =>
                              edgeNotice(locale, kind, at),
                            ),
                            'error',
                          );
                        });
                    },
                  }
                : undefined;
            toast.showToast(
              tf(
                locale,
                edge === 'start'
                  ? 'transcription.video.frameStartSaved'
                  : 'transcription.video.frameEndSaved',
                { time: formatPlaybackTime(time / 1000) },
              ),
              'success',
              undefined,
              key,
              action,
            );
            await refresh();
          } catch (error) {
            if (live.current.scopeKey === scopeKey)
              toast.showToast(
                edgeFailureMessage(error, time, (kind, at) => edgeNotice(locale, kind, at)),
                'error',
              );
          } finally {
            frameBusy.current = false;
            setFrameSaving(false);
          }
        })();
      });
    };
    return {
      unitId: unit.id,
      scopeKey,
      revision: model ?? null,
      check: (time: number) => call.previewUnitFrameEdges(sessionId, unit.id, time),
      move,
    } satisfies VideoFrameEdit;
  }
  return frameEdit;
}
