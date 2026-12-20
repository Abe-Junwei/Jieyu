import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const SAMPLE_RATE = 48000;

export function DesktopWaveformSamples({
  mediaUrl,
  decoded,
  amplitudePeak,
  display,
  scroll,
  pixelsPerSecond,
  width,
  height,
  duration,
}: {
  mediaUrl: string | null;
  decoded?: AudioBuffer | null;
  amplitudePeak: number;
  display: boolean;
  scroll: number;
  pixelsPerSecond: number;
  width: number;
  height: number;
  duration: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [windowSamples, setWindowSamples] = useState<{ start: number; samples: DataView } | null>(
    null,
  );
  const visibleStart = scroll / pixelsPerSecond;
  const visibleEnd = Math.min(duration, (scroll + width) / pixelsPerSecond);
  const start = Math.max(0, Math.floor(visibleStart) - 2);
  const end = Math.min(Math.ceil(duration), Math.ceil(visibleEnd) + 2);
  const covered =
    decoded != null ||
    (windowSamples !== null &&
      windowSamples.start <= visibleStart &&
      windowSamples.start + windowSamples.samples.byteLength / 2 / SAMPLE_RATE >=
        visibleEnd - 0.005);
  const bufferedEnd = windowSamples
    ? windowSamples.start + windowSamples.samples.byteLength / 2 / SAMPLE_RATE
    : 0;
  const needsSamples =
    !covered ||
    (visibleEnd + 0.5 < duration && bufferedEnd < visibleEnd + 0.5) ||
    (visibleStart > 0.5 && (windowSamples?.start ?? 0) > visibleStart - 0.5);
  const ratio = window.devicePixelRatio || 1;

  useEffect(() => {
    if (!mediaUrl || !needsSamples || end <= start) return;
    const source = mediaUrl;
    const abort = new AbortController();
    const timer = window.setTimeout(() => {
      const url = new URL(source);
      url.searchParams.set('waveform-samples', '1');
      url.searchParams.set('start', String(start));
      url.searchParams.set('length', String(end - start));
      void fetch(url, { signal: abort.signal })
        .then(async (response) => {
          if (!response.ok) return;
          const buffer = await response.arrayBuffer();
          if (!abort.signal.aborted) setWindowSamples({ start, samples: new DataView(buffer) });
        })
        .catch(() => {
          /* The overview stays visible if sample decoding is unavailable. */
        });
    }, 50);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [mediaUrl, start, end, needsSamples]);

  // Repaint paused samples on palette changes without invalidating the audio window.
  const [paletteRevision, setPaletteRevision] = useState(0);
  useLayoutEffect(() => {
    const observer = new MutationObserver(() => setPaletteRevision((value) => value + 1));
    observer.observe(document.documentElement, {
      attributeFilter: ['data-appearance', 'data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (!display || !covered || !canvas.current) return;
    const context = canvas.current.getContext('2d');
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    context.strokeStyle = getComputedStyle(canvas.current).color;
    context.lineWidth = 1;
    context.beginPath();
    const decodedSamples = decoded?.getChannelData(0);
    const sampleStart = decodedSamples ? 0 : (windowSamples?.start ?? 0);
    const sampleRate = decoded?.sampleRate ?? SAMPLE_RATE;
    const pcm = windowSamples?.samples;
    const count = decodedSamples?.length ?? (pcm?.byteLength ?? 0) / 2;
    const from = Math.max(0, Math.floor((visibleStart - sampleStart) * sampleRate));
    const to = Math.min(count - 1, Math.ceil((visibleEnd - sampleStart) * sampleRate));
    if (from > to) return;
    const read = (index: number) =>
      decodedSamples?.[index] ?? (pcm?.getInt16(index * 2, true) ?? 0) / 32768;
    const draw = (index: number) => {
      const x = (sampleStart + index / sampleRate - visibleStart) * pixelsPerSecond;
      const y = height * (0.5 - read(index) / (2 * amplitudePeak));
      if (index === from) context.moveTo(x, y);
      else context.lineTo(x, y);
    };
    draw(from);
    const stride = Math.max(1, Math.floor(sampleRate / (pixelsPerSecond * ratio)));
    for (let index = from + 1; index <= to; index += stride) {
      let low = index;
      let high = index;
      for (let sample = index + 1; sample < Math.min(index + stride, to + 1); sample++) {
        if (read(sample) < read(low)) low = sample;
        if (read(sample) > read(high)) high = sample;
      }
      draw(Math.min(low, high));
      if (low !== high) draw(Math.max(low, high));
    }
    context.stroke();
  }, [
    paletteRevision,
    display,
    amplitudePeak,
    covered,
    windowSamples,
    decoded,
    ratio,
    width,
    height,
    pixelsPerSecond,
    visibleStart,
    visibleEnd,
  ]);

  return (
    <canvas
      ref={canvas}
      className="desktop-tx-wave-samples"
      data-ready={(display && covered) || undefined}
      width={Math.round(width * ratio)}
      height={Math.round(height * ratio)}
      aria-hidden="true"
    />
  );
}
