import { t, type Locale } from '../i18n';

const KEY = 'jieyu:desktop-paired-source-width';
const MIN = 36;
const MAX = 64;
const clamp = (ratio: number) => Math.min(MAX, Math.max(MIN, Math.round(ratio)));

export function readPairedSourceWidth(): number {
  try {
    const current = Number(window.localStorage.getItem(KEY));
    return current >= MIN && current <= MAX ? clamp(current) : 50;
  } catch {
    return 50;
  }
}

export function DesktopPairedReadingColumnResize({
  value,
  onResize,
  locale,
}: {
  value: number;
  onResize: (value: number) => void;
  locale: Locale;
}) {
  const change = (ratio: number) => {
    const width = clamp(ratio);
    if (width === value) return;
    onResize(width);
    try {
      window.localStorage.setItem(KEY, String(width));
    } catch {
      // The current window still keeps the adjusted width.
    }
  };
  return (
    <div
      className="desktop-paired-reading__divider"
      role="separator"
      aria-orientation="vertical"
      aria-label={t(locale, 'transcription.pairedReading.columnResizeSeparator')}
      aria-valuemin={MIN}
      aria-valuemax={MAX}
      aria-valuenow={value}
      aria-valuetext={`${value}% / ${100 - value}%`}
      tabIndex={0}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const header = event.currentTarget.parentElement?.getBoundingClientRect();
        if (header && header.width > 0)
          change(((event.clientX - header.left) / header.width) * 100);
      }}
      onDoubleClick={() => change(50)}
      onKeyDown={(event) => {
        const next = { ArrowLeft: value - 1, ArrowRight: value + 1, Home: MIN, End: MAX }[
          event.key
        ];
        if (next === undefined) return;
        event.preventDefault();
        event.stopPropagation();
        change(next);
      }}
    />
  );
}
