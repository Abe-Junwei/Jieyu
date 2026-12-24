import { useEffect, useRef, useState } from 'react';
import { ContextMenu } from '../components/ContextMenu';
import { PanelButton } from '../components/ui/PanelButton';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, useLocale } from '../i18n';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { NamingPresetManager } from './NamingPresetManager';

export function useNamingMenu(width: number) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [manager, setManager] = useState(false);
  const closeMenu = () => setMenu(null);
  useEffect(() => {
    if (!menu) return;
    // DialogShell stops bubbling mousedown. Dismiss this menu first, even on its backdrop.
    function outside(event: MouseEvent) {
      const node = event.target;
      if (!(node instanceof Element) || node.closest('.desktop-action-menu')) return;
      if (trigger.current?.contains(node) || node.matches('.dialog-overlay')) {
        event.stopPropagation();
        return;
      }
      closeMenu();
    }
    function backdrop(event: MouseEvent) {
      if (event.target instanceof Element && event.target.matches('.dialog-overlay')) {
        event.stopPropagation();
        closeMenu();
      }
    }
    document.addEventListener('mousedown', outside, true);
    document.addEventListener('click', backdrop, true);
    return () => {
      document.removeEventListener('mousedown', outside, true);
      document.removeEventListener('click', backdrop, true);
    };
  }, [menu]);

  function toggle() {
    if (menu) return closeMenu();
    const button = trigger.current;
    if (!button) return;
    button.focus();
    const box = button.getBoundingClientRect();
    setMenu({ x: Math.max(8, box.right - width), y: box.bottom + 4 });
  }
  function closeManager() {
    setManager(false);
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  }
  return {
    menu,
    manager,
    closeMenu,
    closeManager,
    openManager: () => setManager(true),
    buttonProps: {
      ref: trigger,
      'aria-haspopup': 'menu' as const,
      'aria-expanded': !!menu,
      onClick: toggle,
    },
  };
}

export function NamingPresetMenu({
  host,
  sessionId,
  disabled,
}: {
  host: DesktopReadHost;
  sessionId: string;
  disabled: boolean;
}) {
  const locale = useLocale();
  const controls = useNamingMenu(200);
  const label = t(locale, 'app.naming.more');
  return (
    <>
      <PanelButton
        {...controls.buttonProps}
        variant="ghost"
        disabled={disabled}
        className="preset-overflow"
        aria-label={label}
        title={label}
      >
        <JieyuIcon name="EllipsisVertical" />
      </PanelButton>
      {controls.menu && (
        <ContextMenu
          {...controls.menu}
          className="desktop-action-menu desktop-action-menu--narrow"
          items={[{ label: t(locale, 'app.naming.manage'), onClick: controls.openManager }]}
          onClose={controls.closeMenu}
        />
      )}
      {controls.manager && (
        <NamingPresetManager host={host} sessionId={sessionId} onClose={controls.closeManager} />
      )}
    </>
  );
}
