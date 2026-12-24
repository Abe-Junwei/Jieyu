import { useLayoutEffect, useRef, useState } from 'react';
import {
  createDesktopClient,
  EDIT_OUTCOME_UNKNOWN,
  type DesktopProjectRead,
} from '../app/desktopProjectReadPageAccess';
import { useToast } from '../contexts/ToastContext';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, tf, useLocale } from '../i18n';
import {
  DESKTOP_VAD_MAX_DURATION_SEC,
  getVadMediaBackend,
  VadMediaDurationError,
} from '../services/vad/VadMediaBackend';
import { DESKTOP_PEAK_MAX_DURATION_SEC, desktopPeakOverviewUrl } from '../utils/desktopWaveform';
import { secToMs } from '../utils/timeMs';

interface Input {
  sessionId: string | null;
  model: DesktopProjectRead | null;
  selectionPending: boolean;
  refresh: () => Promise<unknown>;
  desktopCall: DesktopReadHost['desktopCall'] | undefined;
  playbackDuration: number;
  ready: boolean;
}

export function useDesktopTranscriptionAutoSegmentController(input: Input) {
  const locale = useLocale();
  const { showToast } = useToast();
  const { sessionId, model, desktopCall } = input;
  const manuscriptId = model?.manuscriptId;
  const layer = model?.layers.find((item) => item.id === model.layerId);
  const mediaId = model?.manuscripts.find((item) => item.id === manuscriptId)?.mediaId;
  const mediaUrl = model?.audioUrl;
  const target =
    sessionId &&
    manuscriptId &&
    mediaId &&
    mediaUrl &&
    desktopCall &&
    !input.selectionPending &&
    layer?.tierType === 'time-aligned' &&
    layer.contentType === 'transcription'
      ? { sessionId, manuscriptId, mediaId, mediaUrl, layerId: layer.id, desktopCall }
      : null;
  const key =
    target === null
      ? null
      : JSON.stringify([
          target.sessionId,
          target.manuscriptId,
          target.layerId,
          target.mediaId,
          target.mediaUrl,
        ]);
  const active = useRef<{ request: AbortController; saving: boolean } | null>(null);
  const mounted = useRef(false);
  const latest = useRef({ key, sessionId, refresh: input.refresh });
  latest.current = { key, sessionId, refresh: input.refresh };
  const [phase, setPhase] = useState<'idle' | 'detecting' | 'saving'>('idle');
  const durationLimit = desktopPeakOverviewUrl(target?.mediaUrl)
    ? DESKTOP_PEAK_MAX_DURATION_SEC
    : DESKTOP_VAD_MAX_DURATION_SEC;

  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useLayoutEffect(
    () => () => {
      active.current?.request.abort();
    },
    [key],
  );

  const run = async () => {
    if (target === null || !input.ready || active.current !== null) return;
    if (input.playbackDuration > durationLimit) {
      showToast(
        tf(locale, 'app.desktopTranscription.autoSegmentTooLong', {
          seconds: durationLimit,
        }),
        'error',
      );
      return;
    }
    const request = new AbortController();
    const job = { request, saving: false };
    active.current = job;
    setPhase('detecting');
    const current = () => !request.signal.aborted && latest.current.key === key;
    const client = createDesktopClient({
      desktopCall: (session, method, args) => {
        // Receipt inspection may finish out of view. An unsent retry must not write to the old layer.
        if (method === 'units.autoSegment' && !current()) {
          return Promise.reject(new DOMException('Auto segmentation cancelled', 'AbortError'));
        }
        return target.desktopCall(session, method, args);
      },
    });
    try {
      const media = (await client.listMedia(target.sessionId)).find(
        (item) => item.id === target.mediaId,
      );
      if (!current()) return;
      if (!media) throw new Error('Auto segmentation media is missing');
      await import('../services/vad/VadMediaBackend.browser');
      if (!current()) return;
      const backend = getVadMediaBackend();
      if (!backend) throw new Error('VAD backend unavailable');
      const result = await backend.run(
        {
          mediaId: target.mediaId,
          mediaUrl: target.mediaUrl,
          durationSec: input.playbackDuration,
        },
        { signal: request.signal, desktopContinuous: true },
      );
      if (!current()) return;
      const candidates = result.segments
        .map(({ start, end }) => ({
          startMs: secToMs(start),
          endMs: secToMs(end),
        }))
        .filter(({ startMs, endMs }) => startMs < endMs);
      if (candidates.length > 0) {
        job.saving = true;
        setPhase('saving');
      }
      const units =
        candidates.length === 0
          ? []
          : await client.autoSegment(target.sessionId, {
              manuscriptId: target.manuscriptId,
              layerId: target.layerId,
              mediaId: target.mediaId,
              durationMs: secToMs(media.duration),
              engine: result.engine,
              candidates,
            });
      if (units.length > 0 && mounted.current && latest.current.sessionId === target.sessionId) {
        try {
          await latest.current.refresh();
        } catch {
          if (current())
            showToast(t(locale, 'app.desktopTranscription.autoSegmentUnrefreshed'), 'error', 0);
          return;
        }
      }
      if (!current()) return;
      showToast(
        units.length === 0
          ? t(locale, 'app.desktopTranscription.autoSegmentEmpty')
          : tf(locale, 'transcription.projectMedia.vadDone', { count: units.length }),
        units.length === 0 ? 'info' : 'success',
      );
    } catch (error) {
      if (!current()) return;
      if (error instanceof VadMediaDurationError && error.reason === 'over-limit') {
        showToast(
          tf(locale, 'app.desktopTranscription.autoSegmentTooLong', {
            seconds: durationLimit,
          }),
          'error',
        );
      } else {
        showToast(
          t(
            locale,
            error instanceof Error && error.message === EDIT_OUTCOME_UNKNOWN
              ? 'app.desktopTranscription.autoSegmentUnknown'
              : 'transcription.projectMedia.vadFailed',
          ),
          'error',
          error instanceof Error && error.message === EDIT_OUTCOME_UNKNOWN ? 0 : undefined,
        );
      }
    } finally {
      active.current = null;
      if (mounted.current) setPhase('idle');
    }
  };
  const cancel = () => {
    const job = active.current;
    if (!job || job.saving || job.request.signal.aborted) return;
    job.request.abort();
    showToast(t(locale, 'transcription.toolbar.autoSegmentCancelled'), 'info');
  };
  return {
    ready: target !== null && input.ready,
    busy: phase !== 'idle',
    cancellable: phase === 'detecting',
    run: () => void run(),
    cancel,
  };
}
