import { useCallback, useEffect, useId } from 'react';
import { useToast, type ToastVariant } from '../../contexts/ToastContext';

/** Form errors expire with their owner, independently of other saving or voice feedback. */
export function useDesktopFormToast() {
  const key = `desktop-form/${useId()}`;
  const { showToast: show, dismissToast } = useToast();
  const clearToast = useCallback(() => dismissToast(key), [dismissToast, key]);
  useEffect(() => clearToast, [clearToast]);
  const showToast = useCallback(
    (message: string, variant: ToastVariant = 'info', delay?: number) => {
      show(message, variant, delay, variant === 'error' ? key : undefined);
    },
    [show, key],
  );
  return { showToast, clearToast };
}
