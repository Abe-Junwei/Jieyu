import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { t, type Locale } from '../i18n';

export function DesktopSpectrogramTiles({
  mediaUrl,
  locale,
  duration,
  pixelsPerSecond,
  scroll,
  width,
}: {
  mediaUrl: string;
  locale: Locale;
  duration: number;
  pixelsPerSecond: number;
  scroll: number;
  width: number;
}) {
  const visibleSeconds = width / pixelsPerSecond;
  const tileSeconds = Math.min(256, 2 ** Math.ceil(Math.log2(Math.max(0.125, visibleSeconds / 8))));
  const rasterScale = Math.max(1, window.devicePixelRatio);
  const columns = Math.min(
    4096,
    Math.max(16, Math.ceil(tileSeconds * pixelsPerSecond * rasterScale)),
  );
  const resolution = `${tileSeconds}/${columns}`;
  const first = Math.max(0, Math.floor(scroll / pixelsPerSecond / tileSeconds));
  const end = Math.min(
    Math.ceil(duration / tileSeconds),
    Math.ceil((scroll + width) / pixelsPerSecond / tileSeconds),
  );
  const cache = useRef(new Map<string, string>());
  const [, redraw] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const images = cache.current;
    return () => {
      for (const url of images.values()) URL.revokeObjectURL(url);
      images.clear();
    };
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    setFailed(false);
    async function load() {
      for (let index = first; index < end; index++) {
        const key = `${resolution}/${index}`;
        const images = cache.current;
        if (images.has(key)) continue;
        const url = new URL(mediaUrl);
        url.searchParams.set('spectrogram-tile', '1');
        url.searchParams.set('start', String(index * tileSeconds));
        url.searchParams.set('length', String(tileSeconds));
        const seconds = Math.min(tileSeconds, duration - index * tileSeconds);
        url.searchParams.set(
          'columns',
          String(Math.max(16, Math.ceil((columns * seconds) / tileSeconds))),
        );
        try {
          const response = await fetch(url, { signal: abort.signal });
          if (!response.ok) throw new Error('Unable to decode spectrogram');
          const blob = await response.blob();
          if (abort.signal.aborted) return;
          images.set(key, URL.createObjectURL(blob));
          for (const [cachedKey, cachedUrl] of images) {
            if (images.size <= Math.max(32, end - first)) break;
            const tile = Number(cachedKey.slice(resolution.length + 1));
            if (cachedKey.startsWith(`${resolution}/`) && tile >= first && tile < end) continue;
            images.delete(cachedKey);
            URL.revokeObjectURL(cachedUrl);
          }
          redraw((value) => value + 1);
        } catch {
          if (abort.signal.aborted) return;
          setFailed(true);
        }
      }
    }
    const timer = window.setTimeout(() => void load(), 60);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [mediaUrl, first, end, tileSeconds, columns, resolution, duration]);

  return (
    <div className="desktop-tx-spectral-tiles">
      {Array.from({ length: Math.max(0, end - first) }, (_, offset) => {
        const index = first + offset;
        const start = index * tileSeconds;
        const src = cache.current.get(`${resolution}/${index}`);
        return (
          src && (
            <img
              key={index}
              src={src}
              alt=""
              draggable={false}
              style={
                {
                  '--spectral-tile-left': `${start * pixelsPerSecond - scroll}px`,
                  '--spectral-tile-width': `${Math.min(tileSeconds, duration - start) * pixelsPerSecond}px`,
                } as CSSProperties
              }
            />
          )
        );
      })}
      {failed ? (
        <span role="status">{t(locale, 'app.desktopTranscription.spectrogramFailed')}</span>
      ) : null}
    </div>
  );
}
