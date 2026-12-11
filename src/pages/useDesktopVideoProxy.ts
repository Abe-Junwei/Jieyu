import { useToast } from '../contexts/ToastContext';
import { t, useLocale } from '../i18n';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import { useEffect, useRef, useState } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import { readDesktopProjectHost } from '../desktop/projectReadHost';
import type {
  DesktopVideoExchangeContent,
  DesktopVideoProxyAction,
  DesktopVideoProxyState,
} from '../desktop/videoProxyTypes';

export function useDesktopVideoProxy(
  sessionId: string | null | undefined,
  manuscriptId: string | undefined,
  original: string | null,
  blocked: boolean,
) {
  const { showToast, dismissToast } = useToast();
  const locale = useLocale();
  const host = readDesktopProjectHost();
  const call = host?.desktopVideoProxy;
  const key =
    featureFlags.desktopVideoAnnotationEnabled &&
    !blocked &&
    call &&
    sessionId &&
    manuscriptId &&
    original
      ? JSON.stringify([sessionId, manuscriptId, original])
      : null;
  const [view, setView] = useState<{ key: string; state: DesktopVideoProxyState }>();
  const [confirmation, setConfirmation] = useState<string>();
  const controller = useRef<(action: DesktopVideoProxyAction) => void>(() => undefined);

  useEffect(() => {
    if (!key || !call || !sessionId || !manuscriptId) return;
    let live = true;
    let generating = false;
    let sequence = 0;
    let poll: ReturnType<typeof setTimeout> | undefined;
    const invoke = (action: DesktopVideoProxyAction) => call(sessionId, manuscriptId, action);
    function update(state: DesktopVideoProxyState) {
      if (!live) return;
      setView({ key: key!, state });
      clearTimeout(poll);
      if (state.kind === 'working') {
        poll = setTimeout(() => {
          const version = sequence;
          void invoke('status')
            .then((next) => {
              if (version === sequence && (!generating || next.kind === 'working')) update(next);
            })
            .catch(() => undefined);
        }, 160);
      }
    }
    controller.current = (action) => {
      const version = ++sequence;
      generating = action === 'generate';
      if (action === 'locate') dismissToast('video-original-locate');
      if (action === 'remove') dismissToast('video-copy-remove');
      if (generating) {
        const previous = viewRef.current;
        if (previous && 'filename' in previous)
          update({ kind: 'working', filename: previous.filename, progress: 0 });
      }
      void invoke(action)
        .then((state) => {
          if (!live || version !== sequence) return;
          generating = false;
          update(state);
          if (action === 'locate' && state.kind === 'active' && state.locateFailed)
            showToast(
              t(locale, 'transcription.video.proxyLocateFailed'),
              'error',
              undefined,
              'video-original-locate',
            );
          if (action === 'remove' && state.kind !== 'idle')
            showToast(
              t(locale, 'transcription.video.proxyRemoveFailed'),
              'error',
              undefined,
              'video-copy-remove',
            );
          if (
            action === 'locate' &&
            (state.kind === 'ready' || (state.kind === 'active' && !state.originalProblem))
          ) {
            void emitDesktopDomainEvent({ type: 'project.contentsChanged', sessionId });
          }
        })
        .catch(() => {
          if (!live || version !== sequence) return;
          generating = false;
          if (action === 'locate' || action === 'remove') {
            showToast(
              t(
                locale,
                action === 'locate'
                  ? 'transcription.video.proxyLocateFailed'
                  : 'transcription.video.proxyRemoveFailed',
              ),
              'error',
              undefined,
              action === 'locate' ? 'video-original-locate' : 'video-copy-remove',
            );
            return;
          }
          const previous = viewRef.current;
          update(
            previous && 'filename' in previous
              ? { kind: 'failed', filename: previous.filename }
              : { kind: 'unavailable' },
          );
        });
    };
    controller.current('status');
    return () => {
      live = false;
      clearTimeout(poll);
      if (generating) void invoke('cancel').catch(() => undefined);
      controller.current = () => undefined;
    };
  }, [key, call, sessionId, manuscriptId, locale, showToast, dismissToast]);
  const state = key && view?.key === key ? view.state : undefined;
  const viewRef = useRef(state);
  viewRef.current = state;
  return {
    state,
    exchange:
      key && host?.desktopVideoExchange && sessionId && manuscriptId
        ? (content?: DesktopVideoExchangeContent, sourceKey?: string) =>
            host.desktopVideoExchange!(sessionId, manuscriptId, content, sourceKey)
        : undefined,
    confirmation: !!key && confirmation === key,
    ask: () => {
      if (key) setConfirmation(key);
    },
    dismiss: () => setConfirmation(undefined),
    generate: () => {
      setConfirmation(undefined);
      controller.current('generate');
    },
    cancel: () => controller.current('cancel'),
    activate: () => controller.current('activate'),
    locate: () => controller.current('locate'),
    remove: () => controller.current('remove'),
  };
}
