import { useEffect } from 'react';
import { useDesktopFormToast } from '../../hooks/desktop/useDesktopFormToast';
import { t, useLocale } from '../../i18n';

// Only the notification is dismissible. The form retains the recovery action.
export function SaveOutcomeToast() {
  const { showToast } = useDesktopFormToast();
  const locale = useLocale();
  useEffect(() => {
    // A replayed mount must not enqueue an exiting duplicate.
    let current = true;
    queueMicrotask(() => {
      if (current) showToast(t(locale, 'app.metadata.unknown'), 'error', 0);
    });
    return () => {
      current = false;
    };
  }, [showToast, locale]);
  return null;
}
