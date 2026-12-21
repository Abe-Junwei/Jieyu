import '../../styles/foundation/form-layout.css';
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type RefObject,
  type ReactNode,
} from 'react';
import { JieyuIcon } from './JieyuIcon';
import { tf, useLocale } from '../../i18n';
import { JIEYU_ICON_INLINE } from '../../utils/jieyuIcon';

export const FormDisclosureState = createContext<Map<string, boolean> | null>(null);

export function FormDisclosure({
  title,
  caption,
  keepCaption = false,
  pending,
  initial = false,
  compact = false,
  children,
}: {
  title: string;
  caption?: string;
  keepCaption?: boolean;
  pending?: string;
  initial?: boolean;
  compact?: boolean;
  children: ReactNode;
}) {
  const store = useContext(FormDisclosureState);
  const locale = useLocale();
  const key = title;
  const initialOpen = useRef(store?.get(key) ?? initial);
  const body = useRef<HTMLDivElement>(null);
  const errors = useFormErrorCount(body);
  const summary = errors ? tf(locale, 'app.directory.errors', { count: errors }) : caption;
  return (
    <details
      className="form-disclosure"
      data-compact={compact}
      data-keep-caption={keepCaption || undefined}
      open={initialOpen.current}
      onToggle={(event) => {
        store?.set(key, event.currentTarget.open);
      }}
    >
      <summary>
        <span>{title}</span>
        {pending && <span className="form-pending">{pending}</span>}
        {summary && (
          <span className="form-caption" data-error={errors > 0}>
            {summary}
          </span>
        )}
        <JieyuIcon name="ChevronRight" className={JIEYU_ICON_INLINE} />
      </summary>
      <div className="form-disclosure-body" ref={body}>
        {children}
      </div>
    </details>
  );
}

export function useFormErrorCount(body: RefObject<HTMLElement | null>) {
  const [errors, setErrors] = useState(0);
  useEffect(() => {
    const element = body.current;
    if (!element) return;
    const update = () =>
      setErrors(
        new Set(
          Array.from(
            element.querySelectorAll('[aria-invalid="true"]'),
            (field) => field.getAttribute('aria-describedby') ?? field,
          ),
        ).size,
      );
    update();
    const observer = new MutationObserver(update);
    observer.observe(element, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['aria-invalid'],
    });
    return () => observer.disconnect();
  }, [body]);
  return errors;
}
