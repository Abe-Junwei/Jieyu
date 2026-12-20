import { useEffect, useRef, useState, type RefObject } from 'react';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { t, useLocale } from '../i18n';

// Reuse the active editor's own validation, cancellation and receipt handling.
// Only its successful commit may resume a pending navigation.
export function useProjectRecordLeave(root: RefObject<HTMLDivElement | null>, active: boolean) {
  const locale = useLocale();
  const closeRecord = useRef<import('../desktop/projectClose').CloseEditor>(null);
  const [confirm, setConfirm] = useState(false);
  const pending = useRef<(() => void) | null>(null);
  // Clicking a tab moves focus before its navigation guard runs. Remember the editor,
  // not the tab or the confirmation dialog's buttons.
  const editor = useRef<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null>(null);
  function rememberField(target: EventTarget) {
    if (
      (target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement) &&
      target.closest('.directory-content, .info-detail')
    )
      editor.current = target;
  }
  function restoreField() {
    const field = editor.current;
    if (!field) return;
    requestAnimationFrame(() => {
      if (!root.current?.contains(field) || !field.getClientRects().length) return;
      field.focus({ preventScroll: true });
      field.scrollIntoView({ block: 'nearest' });
    });
  }
  useEffect(() => {
    if (!active) {
      pending.current = null;
      setConfirm(false);
    }
  }, [active]);
  const action = (command: 'cancel' | 'submit') =>
    root.current?.querySelector<HTMLButtonElement>(
      '.directory-content[data-unconfirmed="false"] :is(.form-action-bar,.directory-footer) [data-form-command="' +
        command +
        '"]',
    );
  const dismiss = () => {
    pending.current = null;
    setConfirm(false);
  };
  const stay = () => {
    dismiss();
    restoreField();
  };
  const guard = (go: () => void) => {
    if (!active) {
      pending.current = null;
      go();
      return;
    }
    const cancel = action('cancel');
    if (!cancel || cancel.matches(':disabled')) return;
    pending.current = go;
    setConfirm(true);
  };
  const resume = () => {
    const go = pending.current;
    pending.current = null;
    go?.();
  };
  const dialog = confirm && (
    <ModalPanel
      hideCloseButton
      isOpen
      onClose={stay}
      title={t(locale, 'app.metadata.leave')}
      closeLabel={t(locale, 'app.dashboard.close')}
      footer={
        <>
          <PanelButton variant="ghost" onClick={stay}>
            {t(locale, 'app.metadata.stay')}
          </PanelButton>
          <PanelButton
            onClick={() => {
              const go = pending.current;
              dismiss();
              action('cancel')?.click();
              go?.();
            }}
          >
            {t(locale, 'app.metadata.discard')}
          </PanelButton>
          <PanelButton
            variant="primary"
            disabled={!action('submit') || action('submit')?.matches(':disabled')}
            onClick={() => {
              setConfirm(false);
              action('submit')?.click();
            }}
          >
            {t(locale, 'app.metadata.saveGo')}
          </PanelButton>
        </>
      }
    >
      {root.current?.querySelector('.directory-content h2')?.textContent}
    </ModalPanel>
  );
  return {
    closeRecord,
    guard,
    dialog,
    rememberField,
    restoreField,
    resume,
    clear: () => {
      pending.current = null;
    },
  };
}
