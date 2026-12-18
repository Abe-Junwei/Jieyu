import { useEffect, useRef, useState } from 'react';
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import type { BasemapSummary, DesktopReadHost } from '../desktop/projectReadHost';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { t, useLocale } from '../i18n';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { DirectoryInput } from './DirectoryInput';

export function BasemapPicker({
  connection,
  save,
  changed,
}: {
  connection: BasemapSummary | null | undefined;
  save: DesktopReadHost['setBasemap'];
  changed: (value: BasemapSummary | null) => void;
}) {
  const locale = useLocale();
  const button = useRef<HTMLButtonElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const osm = t(locale, 'app.directory.osmPreset');
  const custom = connection?.provider === 'xyz' ? connection.host : connection?.savedXyzHost;
  function close() {
    setEditing(false);
    setFailed(false);
    button.current?.focus();
  }
  useEffect(() => {
    if (!editing) return;
    form.current?.querySelector('input')?.focus();
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !form.current?.closest('[inert]')) {
        e.preventDefault();
        e.stopPropagation();
        if (!form.current?.querySelector(':disabled')) close();
      }
    };
    document.addEventListener('keydown', escape, true);
    return () => document.removeEventListener('keydown', escape, true);
  }, [editing]);
  async function apply(value: Parameters<NonNullable<typeof save>>[0]) {
    if (!save || pending) return;
    setPending(true);
    setFailed(false);
    try {
      changed(await save(value));
      close();
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }
  const items: ContextMenuItem[] = [
    {
      label: osm,
      selectionVariant: 'check',
      selectionState: connection?.provider === 'osm' ? 'selected' : 'unselected',
      onClick: () => {
        if (connection?.provider !== 'osm') void apply({ provider: 'osm' });
      },
    },
  ];
  if (custom)
    items.push({
      label: custom,
      selectionVariant: 'check',
      selectionState: connection?.provider === 'xyz' ? 'selected' : 'unselected',
      onClick: () => {
        if (connection?.provider !== 'xyz') void apply({ provider: 'saved-xyz' });
      },
    });
  items.push({
    label: t(locale, 'app.directory.configureXyz'),
    separatorBefore: true,
    onClick: () => setEditing(true),
  });
  return (
    <>
      <PanelButton
        ref={button}
        className="place-basemap"
        aria-haspopup="menu"
        aria-expanded={!!menu}
        aria-label={t(locale, 'app.projectInfo.switchMap')}
        disabled={!save || connection === undefined || pending}
        onMouseDown={(e) => {
          if (menu) e.stopPropagation();
        }}
        onClick={(e) => {
          if (menu) return setMenu(null);
          if (editing) {
            close();
            return;
          }
          setFailed(false);
          const rect = e.currentTarget.getBoundingClientRect();
          setMenu({ x: rect.left, y: rect.bottom + 4 });
        }}
      >
        {connection?.provider === 'osm'
          ? osm
          : (connection?.host ?? t(locale, 'app.projectInfo.switchMap'))}
        <JieyuIcon name="ChevronDown" className={JIEYU_ICON_INLINE} />
      </PanelButton>
      {menu && (
        <ContextMenu
          appearance="desktop-transcription"
          className="desktop-choice-menu"
          {...menu}
          items={items}
          onClose={() => {
            setMenu(null);
            button.current?.focus();
          }}
        />
      )}
      {editing && (
        <form
          ref={form}
          className="desktop-popover place-map-config"
          onKeyDownCapture={protectCompositionEnter}
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            void apply({
              provider: 'xyz',
              template: String(data.get('template') ?? ''),
              attribution: String(data.get('credit') ?? ''),
            });
          }}
        >
          <h3>{t(locale, 'app.directory.customXyz')}</h3>
          <p>{t(locale, 'app.directory.xyzHelp')}</p>
          <FormField label={t(locale, 'app.directory.xyzUrl')}>
            <DirectoryInput
              name="template"
              type="password"
              autoComplete="off"
              maxLength={2048}
              required
              disabled={pending}
            />
          </FormField>
          <FormField label={t(locale, 'app.directory.xyzCredit')}>
            <DirectoryInput
              name="credit"
              defaultValue={connection?.attribution}
              maxLength={180}
              required
              disabled={pending}
            />
          </FormField>
          {failed && <p role="alert">{t(locale, 'app.directory.basemapError')}</p>}
          <div className="directory-row">
            {custom && (
              <PanelButton disabled={pending} variant="ghost" onClick={() => void apply(null)}>
                {t(locale, 'app.directory.removeBasemap')}
              </PanelButton>
            )}
            <PanelButton disabled={pending} onClick={close}>
              {t(locale, 'app.dashboard.cancel')}
            </PanelButton>
            <PanelButton type="submit" variant="primary" disabled={pending}>
              {t(locale, 'app.directory.saveBasemap')}
            </PanelButton>
          </div>
        </form>
      )}
      {!editing && failed && <p role="alert">{t(locale, 'app.directory.basemapError')}</p>}
    </>
  );
}
