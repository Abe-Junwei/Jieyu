import { useEffect, useRef, useState } from 'react';

const MATCH_SECONDS = 0.0006;
type Direction = -1 | 1;
type FrameState = {
  video: HTMLVideoElement;
  url: string;
  loading: boolean;
  index: number;
  count: number;
  time: number | null;
};

function renderedIndex(frames: readonly number[], timestamp: number): number {
  let left = 0,
    right = frames.length;
  while (left < right) {
    const middle = (left + right) >>> 1;
    if (frames[middle]! < timestamp - MATCH_SECONDS) left = middle + 1;
    else right = middle;
  }
  if (Math.abs((frames[left] ?? Infinity) - timestamp) > MATCH_SECONDS) return -1;
  return Math.abs((frames[left + 1] ?? Infinity) - timestamp) <= MATCH_SECONDS ? -1 : left;
}

/** Time is exposed only for an indexed frame observed on the currently paused video. */
export function useDesktopVideoFrames(
  video: HTMLVideoElement | undefined,
  url: string | null,
  enabled: boolean,
  seek: (time: number) => void,
) {
  const [state, setState] = useState<FrameState>();
  const stepRef = useRef<(direction: Direction) => void>(() => undefined);
  const readTimeRef = useRef<() => number | null>(() => null);
  const seekRef = useRef(seek);
  seekRef.current = seek;

  useEffect(() => {
    if (!enabled || !url || !video || typeof video.requestVideoFrameCallback !== 'function') return;
    const abort = new AbortController();
    let frames: number[] = [];
    let loading = true;
    let callback: number | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let latest = Number.NaN;
    let target = -1;
    const queue: Direction[] = [];
    const current = () => {
      if (!video.paused || video.seeking) return -1;
      const index = renderedIndex(frames, latest);
      if (index < 0) return -1;
      const now = video.currentTime;
      return now >= frames[index]! - MATCH_SECONDS &&
        now < (frames[index + 1] ?? video.duration + MATCH_SECONDS)
        ? index
        : -1;
    };
    readTimeRef.current = () => {
      const index = current();
      return index < 0 || target >= 0 ? null : frames[index]!;
    };
    const publish = () => {
      const index = current();
      setState({
        video,
        url,
        index: target >= 0 ? target : index,
        loading,
        count: frames.length,
        time: index < 0 || target >= 0 ? null : frames[index]!,
      });
    };
    const reset = () => {
      target = -1;
      queue.length = 0;
      clearTimeout(timeout);
    };
    const advance = () => {
      if (target >= 0) return;
      const from = current();
      while (from >= 0 && queue.length > 0) {
        const next = from + queue.shift()!;
        if (next < 0 || next >= frames.length) continue;
        target = next;
        const start = frames[next]!;
        const end = frames[next + 1] ?? video.duration;
        if (!(end > start)) {
          reset();
          break;
        }
        publish();
        seekRef.current(start + (end - start) / 2);
        timeout = setTimeout(() => {
          reset();
          latest = Number.NaN;
          publish();
        }, 2500);
        return;
      }
      publish();
    };
    const confirm = () => {
      if (target >= 0 && current() === target) {
        clearTimeout(timeout);
        target = -1;
        advance();
      } else if (video.paused) publish();
    };
    const observe = (_: number, details: VideoFrameCallbackMetadata) => {
      latest = details.mediaTime;
      confirm();
      callback = video.requestVideoFrameCallback(observe);
    };
    const playing = () => {
      reset();
      publish();
    };
    const seeking = () => {
      if (target >= 0) {
        const start = frames[target]!;
        const end = frames[target + 1] ?? video.duration;
        if (video.currentTime < start || video.currentTime >= end) reset();
      }
      publish();
    };
    stepRef.current = (direction) => {
      if (queue.length >= 16 || (target < 0 && current() < 0)) return;
      queue.push(direction);
      advance();
    };
    callback = video.requestVideoFrameCallback(observe);
    video.addEventListener('play', playing, { signal: abort.signal });
    video.addEventListener('pause', confirm, { signal: abort.signal });
    video.addEventListener('seeking', seeking, { signal: abort.signal });
    video.addEventListener('seeked', confirm, { signal: abort.signal });
    publish();
    const endpoint = new URL(url);
    endpoint.searchParams.set('video-frame-index', '1');
    void fetch(endpoint, { signal: abort.signal })
      .then(async (response) => {
        const data: unknown = response.ok ? await response.json() : null;
        if (
          !abort.signal.aborted &&
          Array.isArray(data) &&
          data.every(
            (time, i) =>
              typeof time === 'number' &&
              Number.isFinite(time) &&
              time >= 0 &&
              (i === 0 || time > data[i - 1]),
          )
        )
          frames = data;
      })
      .catch(() => undefined)
      .finally(() => {
        if (!abort.signal.aborted) {
          loading = false;
          publish();
        }
      });
    return () => {
      abort.abort();
      reset();
      if (callback !== undefined) video.cancelVideoFrameCallback(callback);
      stepRef.current = () => undefined;
      readTimeRef.current = () => null;
    };
  }, [enabled, url, video]);

  const current = enabled && state?.video === video && state?.url === url ? state : undefined;
  return {
    state: current,
    step: (direction: Direction) => stepRef.current(direction),
    readTime: () => readTimeRef.current(),
  };
}
