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
  showCount = false,
  pending,
  initial = false,
  compact = false,
  onManualChange,
  children,
}: {
  title: string;
  caption?: string;
  showCount?: boolean;
  pending?: string;
  initial?: boolean;
  compact?: boolean;
  onManualChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  const store = useContext(FormDisclosureState);
  const locale = useLocale();
  const key = title;
  const initialOpen = useRef(store?.get(key) ?? initial);
  const [expanded, setExpanded] = useState(initialOpen.current);
  const body = useRef<HTMLDivElement>(null);
  const errors = useFormErrorCount(body);
  const summary = errors ? tf(locale, 'app.directory.errors', { count: errors }) : caption;
  return (
    <details
      className="form-disclosure"
      data-count={showCount || undefined}
      data-compact={compact}
      open={initialOpen.current}
      onToggle={(event) => {
        setExpanded(event.currentTarget.open);
        store?.set(key, event.currentTarget.open);
      }}
    >
      <summary
        onClick={(event) => {
          const details = event.currentTarget.closest('details');
          if (!details || event.defaultPrevented) return;
          if (details.open && body.current?.contains(document.activeElement))
            event.currentTarget.focus();
          onManualChange?.(!details.open);
        }}
      >
        <span>{title}</span>
        {!expanded && pending && <span className="form-pending">{pending}</span>}
        {(!expanded || showCount) && summary && (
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
