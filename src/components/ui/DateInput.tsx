import { useId, useRef, useState, type InputHTMLAttributes } from 'react';
import { t, tf, useLocale } from '../../i18n';
import { JIEYU_ICON_PANEL } from '../../utils/jieyuIcon';
import { JieyuIcon } from './JieyuIcon';
import { joinClassNames } from './classNames';
import { hasDefiniteDateError, normalizeDate } from './dateValue';
import { DateInputPopup, type DatePrecision } from './DateInputPopup';
import '../../styles/components/date-input.css';

type DateInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  value: string;
  onChange: (value: string) => void;
  onValidate?: (value: string) => void;
  /** A calendar choice completes input after the opener has already blurred. */
  onCalendarSelect?: () => void;
  label: string;
  precision?: DatePrecision;
};

export function DateInput({
  value,
  onChange,
  onValidate,
  onCalendarSelect,
  precision = 'capture',
  label,
  className,
  onBlur,
  onKeyDown,
  ...props
}: DateInputProps) {
  const locale = useLocale();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [anchor, open] = useState<HTMLInputElement | null>(null);
  const editable = !props.disabled && !props.readOnly;
  const expanded = !!anchor && editable;
  const normalized =
    precision === 'year' && /^\d{1,3}$/.test(value) && Number(value) > 0
      ? value.padStart(4, '0')
      : normalizeDate(value);
  const pickLabel = tf(locale, 'app.dateInput.open', { label });
  function commit() {
    if (!editable) return;
    if (normalized !== value) onChange(normalized);
    onValidate?.(normalized);
  }

  return (
    <div className="date-input">
      <input
        ref={input}
        type="text"
        autoComplete="off"
        placeholder={precision === 'year' ? undefined : t(locale, 'app.dateInput.placeholder')}
        {...props}
        className={joinClassNames('input', className)}
        value={value}
        onBlur={(event) => {
          commit();
          onBlur?.(event);
        }}
        onChange={(event) => {
          const next = event.target.value;
          onChange(next);
          if (
            precision !== 'year' &&
            !(event.nativeEvent as InputEvent).isComposing &&
            hasDefiniteDateError(next)
          )
            onValidate?.(next);
        }}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          if (
            !editable ||
            event.defaultPrevented ||
            event.nativeEvent.isComposing ||
            event.nativeEvent.keyCode === 229
          )
            return;
          const show = event.altKey && event.key === 'ArrowDown';
          if (!show && event.key !== 'Enter') return;
          event.preventDefault();
          event.stopPropagation();
          if (show) open(input.current);
          else commit();
        }}
      />
      {value && editable && (
        <button
          className="date-input-clear"
          type="button"
          aria-label={tf(locale, 'app.dateInput.clear', { label })}
          onClick={() => {
            onChange('');
            input.current?.focus();
          }}
        >
          <JieyuIcon name="X" className={JIEYU_ICON_PANEL} />
        </button>
      )}
      <button
        className="date-input-open"
        type="button"
        aria-label={pickLabel}
        aria-haspopup="dialog"
        aria-expanded={expanded}
        aria-controls={expanded ? id : undefined}
        disabled={!editable}
        onClick={() => open(input.current)}
      >
        <JieyuIcon name="CalendarDays" className={JIEYU_ICON_PANEL} />
      </button>
      {anchor && (
        <DateInputPopup
          anchor={anchor}
          id={id}
          label={pickLabel}
          precision={precision}
          value={normalized}
          disabled={!editable}
          onClose={(next) => {
            open(null);
            if (editable && next != null) {
              onChange(next);
              onCalendarSelect?.();
            }
          }}
        />
      )}
    </div>
  );
}
