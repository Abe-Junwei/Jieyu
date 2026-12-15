import { useId, useLayoutEffect, useRef, useState, type InputHTMLAttributes } from 'react';
import { joinClassNames } from '../components/ui/classNames';
import { t, tf, useLocale } from '../i18n';

// Keep native constraint checks, but place the correction next to the field, including in closed groups.
export function DirectoryInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const locale = useLocale();
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const validate = (input: HTMLInputElement) => {
    const v = input.validity;
    if (v.valid) return setError('');
    if (v.rangeOverflow || v.rangeUnderflow)
      return setError(tf(locale, 'app.directory.rangeError', { min: input.min, max: input.max }));
    if (v.stepMismatch) return setError(t(locale, 'app.directory.integerError'));
    if (v.patternMismatch && props.pattern === '[a-z]{3}')
      return setError(t(locale, 'app.directory.isoError'));
    setError(t(locale, v.badInput ? 'app.metadata.fieldInvalid' : 'app.metadata.fieldRequired'));
  };
  useLayoutEffect(() => {
    if (ref.current?.validity.valid) setError('');
  }, [props.required, props.disabled, props.value]);
  return (
    <>
      <input
        {...props}
        className={joinClassNames('panel-input', props.className)}
        ref={ref}
        aria-invalid={!!error}
        aria-describedby={error ? id : undefined}
        onInvalid={(event) => {
          event.preventDefault();
          const input = event.currentTarget;
          validate(input);
          if (
            Array.from(input.form?.elements ?? []).find(
              (field) =>
                (field instanceof HTMLInputElement ||
                  field instanceof HTMLSelectElement ||
                  field instanceof HTMLTextAreaElement) &&
                field.willValidate &&
                !field.validity.valid,
            ) === input
          ) {
            const group = input.closest('details');
            if (group) group.open = true;
            input.focus();
          }
        }}
        onChange={(event) => {
          if (error) validate(event.currentTarget);
          props.onChange?.(event);
        }}
      />
      {error && (
        <span id={id} className="dialog-field-error" aria-hidden="true">
          {error}
        </span>
      )}
    </>
  );
}
