import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { tf, useLocale } from '../i18n';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';

export const DirectoryDisclosureState = createContext<Map<string, boolean> | null>(null);

export function DirectoryDisclosure({
  title,
  caption,
  initial = false,
  children,
}: {
  title: string;
  caption?: string;
  initial?: boolean;
  children: ReactNode;
}) {
  const store = useContext(DirectoryDisclosureState);
  const locale = useLocale();
  const key = title;
  const initialOpen = useRef(store?.get(key) ?? initial);
  const [expanded, setExpanded] = useState(initialOpen.current);
  const body = useRef<HTMLDivElement>(null);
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
  }, []);
  const summary = errors ? tf(locale, 'app.directory.errors', { count: errors }) : caption;
  return (
    <details
      className="directory-disclosure"
      open={initialOpen.current}
      onToggle={(event) => {
        setExpanded(event.currentTarget.open);
        store?.set(key, event.currentTarget.open);
      }}
    >
      <summary>
        <span>{title}</span>
        {!expanded && summary && (
          <span className={errors ? 'directory-caption dialog-field-error' : 'directory-caption'}>
            {summary}
          </span>
        )}
        <JieyuIcon name="ChevronRight" className={JIEYU_ICON_INLINE} />
      </summary>
      <div className="directory-disclosure-body" ref={body}>
        {children}
      </div>
    </details>
  );
}
