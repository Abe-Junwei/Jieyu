import { useEffect, useMemo, useState } from 'react';
import { featureFlags } from '../ai/config/featureFlags';

/** One native element per manuscript/source; WaveSurfer owns its clock and disposal. */
export function useDesktopVideoController(
  url: string | null,
  manuscriptId?: string,
  videoOnly = false,
) {
  const enabled = videoOnly || featureFlags.desktopVideoSyncV1Enabled;
  const element = useMemo(() => {
    if (!enabled || !url || !manuscriptId) return undefined;
    const video = document.createElement('video');
    video.playsInline = true;
    video.preload = 'metadata';
    video.dataset.testid = 'desktop-sync-video';
    return video;
  }, [enabled, url, manuscriptId]);
  const [facts, setFacts] = useState<{
    element: HTMLVideoElement;
    video: boolean;
    failed: boolean;
  }>();
  const [hidden, setHidden] = useState<HTMLVideoElement>();
  const [fallback, setFallback] = useState<HTMLVideoElement>();
  useEffect(() => {
    if (!element || !url) return;
    const abort = new AbortController();
    let hasVideo = false;
    let failed = false;
    let metadataReady = false;
    const publish = () => {
      if (!abort.signal.aborted)
        setFacts({
          element,
          video: hasVideo || element.videoWidth > 0,
          failed: failed || (hasVideo && metadataReady && element.videoWidth === 0),
        });
    };
    const metadata = () => {
      metadataReady = true;
      hasVideo ||= element.videoWidth > 0;
      publish();
    };
    const error = () => {
      failed = true;
      publish();
    };
    element.addEventListener('loadedmetadata', metadata);
    element.addEventListener('error', error);
    const info = new URL(url);
    info.searchParams.set('video-info', '1');
    void fetch(info, { signal: abort.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const data: unknown = await response.json();
        if (typeof data === 'object' && data && 'hasVideo' in data)
          hasVideo ||= data.hasVideo === true;
        publish();
      })
      .catch(() => {
        /* Metadata events remain authoritative when stream inspection is unavailable. */
      });
    return () => {
      abort.abort();
      element.removeEventListener('loadedmetadata', metadata);
      element.removeEventListener('error', error);
    };
  }, [element, url]);
  const available = !!element && facts?.element === element && facts.video && fallback !== element;
  return {
    videoOnly,
    enabled,
    element,
    available,
    visible: (available || (videoOnly && !!element)) && hidden !== element,
    failed: !!facts && facts.element === element && facts.failed,
    mediaElement: element && fallback !== element ? element : undefined,
    show: () => setHidden(undefined),
    hide: () => setHidden(element),
    useAudio: () => setFallback(element),
  };
}
export type DesktopVideoState = ReturnType<typeof useDesktopVideoController>;
