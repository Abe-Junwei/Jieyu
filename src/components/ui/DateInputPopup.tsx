import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { PickerPanel } from '@rc-component/picker';
import generateConfig from '@rc-component/picker/generate/dayjs';
import zh from '@rc-component/picker/locale/zh_CN';
import en from '@rc-component/picker/locale/en_US';
import dayjs, { type Dayjs } from 'dayjs';
import 'dayjs/locale/zh-cn';
import utc from 'dayjs/plugin/utc';
import { t, useLocale } from '../../i18n';
import { JieyuIcon } from './JieyuIcon';
import { JIEYU_ICON_PANEL } from '../../utils/jieyuIcon';

dayjs.extend(utc);
const formats = { year: 'YYYY', month: 'YYYY-MM', date: 'YYYY-MM-DD' };
const shortcuts = {
  year: 'app.dateInput.thisYear',
  month: 'app.dateInput.thisMonth',
  date: 'app.dateInput.today',
} as const;
type Mode = keyof typeof formats;
type View = Mode | 'decade';
export type DatePrecision = 'capture' | 'birth' | 'day' | 'year';
const modes: Record<DatePrecision, Mode[]> = {
  capture: ['year', 'month', 'date'],
  birth: ['year', 'date'],
  day: ['date'],
  year: ['year'],
};

// Anchor calendar arithmetic to UTC fields, without converting a local date to an instant.
// This also keeps years 0001–0099 out of Date's 1900s shorthand.
function civil(value: string) {
  const [year, month = 1, day = 1] = value.split('-').map(Number);
  return dayjs
    .utc()
    .startOf('day')
    .date(1)
    .year(year!)
    .month(month - 1)
    .date(day);
}
const first = civil('0001');
const last = civil('9999-12-31');

function position(anchor: HTMLElement, dialog: HTMLDialogElement) {
  const rect = anchor.getBoundingClientRect();
  const { width, height } = dialog.getBoundingClientRect();
  const below = window.innerHeight - rect.bottom;
  const top = below >= height + 12 || below >= rect.top ? rect.bottom + 4 : rect.top - height - 4;
  dialog.style.top = Math.max(8, Math.min(top, window.innerHeight - height - 8)) + 'px';
  dialog.style.left =
    Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)) + 'px';
}

interface Props {
  id: string;
  anchor: HTMLInputElement;
  label: string;
  value: string;
  precision: DatePrecision;
  disabled: boolean;
  onClose: (next?: string) => void;
}

export function DateInputPopup({ id, anchor, label, value, precision, disabled, onClose }: Props) {
  const locale = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  const panel = useRef<{ nativeElement: HTMLDivElement }>(null);
  const today = civil(dayjs().format(formats.date));
  const max = precision === 'birth' ? today : last;
  const options = modes[precision];
  const kind = options.find(
    (k) =>
      formats[k].length === value.length &&
      /^\d{4}(-\d\d){0,2}$/.test(value) &&
      civil(value).format(formats[k]) === value &&
      value >= '0001' &&
      value <= max.format(formats.date),
  );
  const initial = kind ?? options.at(-1)!;
  const [mode, setMode] = useState(initial);
  const [view, setView] = useState<View>(initial);
  const [cursor, move] = useState(() => (kind ? civil(value) : today));
  // A browsing anchor (today or the start of a partial date) is not a selection.
  const [selectedView, setSelectedView] = useState<View | undefined>(kind);
  const active = selectedView === view;

  useLayoutEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.open = true;
    const place = () => position(anchor, dialog);
    place();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
    observer?.observe(dialog);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      if (typeof dialog.close === 'function') dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, [anchor]);
  useLayoutEffect(() => {
    panel.current?.nativeElement.focus({ preventScroll: true });
  }, [mode, view]);
  useLayoutEffect(() => {
    if (disabled) onClose();
  }, [disabled, onClose]);

  function select(d: Dayjs) {
    if (d.year() < 1 || d.year() > 9999 || d.format(formats[mode]) > max.format(formats[mode]))
      return;
    onClose(d.format(formats[mode]));
  }
  function keys(e: KeyboardEvent<HTMLDialogElement>) {
    e.stopPropagation();
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.target !== panel.current?.nativeElement) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (view === mode) {
        if (active) select(cursor);
      } else {
        setSelectedView(undefined);
        setView(view === 'decade' ? 'year' : view === 'year' ? 'month' : 'date');
      }
      return;
    }
    const width = view === 'date' ? 7 : 3;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: -width, ArrowDown: width }[e.key];
    const pages = { PageDown: 1, PageUp: -1 }[e.key];
    if (!step && !pages) return;
    e.preventDefault();
    const next = step
      ? cursor.add(
          step * (view === 'decade' ? 10 : 1),
          view === 'date' ? 'day' : view === 'month' ? 'month' : 'year',
        )
      : cursor.add(
          pages! * (view === 'decade' ? 100 : view === 'year' ? 10 : 1),
          view === 'date' && !e.shiftKey ? 'month' : 'year',
        );
    move(next.isBefore(first) ? first : next.isAfter(max) ? max : next);
    setSelectedView(step ? view : undefined);
  }

  const prev = <JieyuIcon name="ChevronLeft" className={JIEYU_ICON_PANEL} />;
  const next = <JieyuIcon name="ChevronRight" className={JIEYU_ICON_PANEL} />;
  return (
    <dialog
      id={id}
      ref={ref}
      className="date-input-popup"
      aria-label={label}
      aria-modal="true"
      onKeyDown={keys}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
          onClose();
      }}
    >
      {options.length > 1 && (
        <div className="date-input-modes">
          {options.map((k) => (
            <button
              type="button"
              key={k}
              aria-pressed={k === mode}
              onClick={() => {
                setMode(k);
                setView(k);
              }}
            >
              {t(locale, `app.dateInput.${k}`)}
            </button>
          ))}
        </div>
      )}
      <PickerPanel<Dayjs>
        ref={panel}
        locale={locale === 'zh-CN' ? zh : en}
        generateConfig={generateConfig}
        picker={mode}
        mode={view}
        pickerValue={cursor}
        value={active ? cursor : null}
        minDate={first}
        maxDate={max}
        disabledDate={(d) => d.isBefore(first) || d.isAfter(max)}
        prevIcon={prev}
        nextIcon={next}
        superPrevIcon={prev}
        superNextIcon={next}
        onPickerValueChange={(d) => {
          move(d.isBefore(first) ? first : d.isAfter(max) ? max : d);
          setSelectedView(undefined);
        }}
        onPanelChange={(_, m) => {
          setSelectedView(undefined);
          if (m === 'decade' || m === 'month' || m === 'year' || m === 'date') setView(m);
        }}
        onSelect={(d) => {
          if (view === mode) select(d);
        }}
      />
      <span className="date-input-live" aria-live="polite">
        {cursor.format(formats[view === 'decade' ? 'year' : view])}
      </span>
      <div className="date-input-footer">
        <button type="button" onClick={() => onClose()}>
          {t(locale, 'app.dashboard.cancel')}
        </button>
        <button type="button" onClick={() => select(today)}>
          {t(locale, shortcuts[mode])}
        </button>
      </div>
    </dialog>
  );
}
