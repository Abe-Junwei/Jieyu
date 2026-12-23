import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import { useState, useEffect } from 'react';
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, useLocale } from '../i18n';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { useImportNaming } from './useImportNaming';
import { NamingPresetManager } from './NamingPresetManager';
import '../styles/pages/import-naming.css';

export function ImportNamingFields({
  naming: n,
  host,
  sessionId,
  disabled,
}: {
  naming: NonNullable<ReturnType<typeof useImportNaming>>;
  host: DesktopReadHost;
  sessionId: string;
  disabled: boolean;
}) {
  const locale = useLocale();
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [manager, setManager] = useState<'new' | 'manage'>();
  const [samples, setSamples] = useState<Record<string, string>>({});
  const { desktopCall } = host;
  useEffect(() => {
    if (!menu) return;
    let cancelled = false;
    const client = createDesktopClient({ desktopCall });
    const load = async () => {
      const values: Record<string, string> = {};
      for (const preset of n.presets ?? []) {
        if (cancelled) return;
        if (!preset.active || preset.nextNumber > 999999999) continue;
        try {
          values[preset.id] = (
            await client.previewPresetImport(sessionId, {
              candidateId: n.candidateId,
              presetId: preset.id,
              description: n.description,
            })
          ).displayName;
        } catch {
          values[preset.id] = '—';
        }
      }
      if (!cancelled) setSamples(values);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [menu, n.presets, desktopCall, sessionId, n.candidateId, n.description]);
  const original = t(locale, 'app.naming.original');
  const selected = n.presets?.find((p) => p.id === n.presetId);
  const label = n.presetId ? (selected?.name ?? t(locale, 'app.workspace.loading')) : original;
  const entry = (id: string, name: string): ContextMenuItem => ({
    id,
    label: name,
    selectionState: n.presetId === id ? 'selected' : 'unselected',
    selectionVariant: 'check',
    onClick: () => n.select(id),
  });
  const items: ContextMenuItem[] = [entry('', original)];
  for (const preset of n.presets ?? []) {
    if (!preset.active) continue;
    const next = preset.nextNumber;
    items.push({
      ...entry(preset.id, preset.name),
      separatorBefore: items.length === 1,
      meta:
        next > 999999999
          ? t(locale, 'app.naming.exhausted')
          : (samples[preset.id] ?? preset.prefix),
    });
  }
  items.push({
    label: t(locale, 'app.naming.manager.new'),
    separatorBefore: true,
    onClick: () => setManager('new'),
  });
  if (n.presets?.length)
    items.push({ label: t(locale, 'app.naming.manage'), onClick: () => setManager('manage') });
  const alert = n.error ? (
    <span role="alert" id="import-name-error">
      {t(locale, `app.naming.${n.error}`)}
    </span>
  ) : null;
  const fieldProps = {
    'aria-invalid': !!n.error,
    'aria-describedby': n.error ? 'import-name-error' : undefined,
    disabled,
    autoFocus: true,
  };
  return (
    <>
      <div className="import-naming">
        <div className="import-naming-heading">
          <label className="dialog-field-label" htmlFor="import-file-name">
            {t(locale, 'app.naming.name')}
          </label>
          <PanelButton
            disabled={disabled}
            variant="subtle"
            size="compact"
            aria-haspopup="menu"
            aria-expanded={!!menu}
            aria-label={t(locale, 'app.naming.preset') + ' · ' + label}
            onClick={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              setSamples({});
              setMenu({ x: box.left, y: box.bottom + 4 });
            }}
          >
            <span>{label}</span>
            <JieyuIcon name="ChevronDown" />
          </PanelButton>
        </div>
        {n.presetId ? (
          <output id="import-file-name" aria-live="polite">
            {n.value?.displayName ?? (n.error ? '—' : t(locale, 'app.naming.preview'))}
          </output>
        ) : (
          <div className="import-naming-stem">
            <input
              className="panel-input"
              aria-description={n.extension}
              {...fieldProps}
              required
              id="import-file-name"
              value={n.stem}
              onChange={(e) => n.setManual(e.target.value)}
            />
            {n.extension && (
              <span
                id="import-suffix"
                ref={(node) => {
                  if (!node) return;
                  const update = () =>
                    node.parentElement?.style.setProperty(
                      '--suffix-width',
                      node.offsetWidth + 'px',
                    );
                  update();
                  const observer = new ResizeObserver(update);
                  observer.observe(node);
                  return () => observer.disconnect();
                }}
                dir="ltr"
              >
                {n.extension}
              </span>
            )}
          </div>
        )}
        {n.suggested && (
          <span className="dialog-field-hint">{t(locale, 'app.naming.suggested')}</span>
        )}
        {!n.presetId && alert && <span className="dialog-field-error">{alert}</span>}
        {n.changed && n.value && (
          <span role="status" className="dialog-field-hint">
            {t(locale, 'app.naming.changed')}
          </span>
        )}
      </div>
      {n.presetId && (
        <>
          <FormField
            label={t(locale, 'app.naming.description')}
            htmlFor="import-naming-description"
            error={alert}
          >
            <input
              {...fieldProps}
              id="import-naming-description"
              placeholder={t(locale, 'app.naming.hint')}
              value={n.description}
              onChange={(e) => n.setDescription(e.target.value)}
            />
          </FormField>
          <label className="panel-checkbox metadata-range">
            <input
              type="checkbox"
              disabled={disabled}
              checked={n.keep}
              onChange={(e) => n.setKeep(e.target.checked)}
            />
            <span>{t(locale, 'app.naming.keep')}</span>
          </label>
        </>
      )}
      {(n.error === 'failed' || !n.presets) && (
        <PanelButton disabled={disabled} variant="subtle" size="compact" onClick={n.reload}>
          {t(locale, 'app.dashboard.retry')}
        </PanelButton>
      )}
      {menu && <ContextMenu {...menu} items={items} onClose={() => setMenu(null)} />}
      {manager && (
        <NamingPresetManager
          host={host}
          sessionId={sessionId}
          candidateId={n.candidateId}
          extension={n.extension}
          continuousId={n.keep ? n.presetId : ''}
          createOnly={manager === 'new'}
          onChanged={(id) => (manager === 'new' ? n.select(id) : n.reload())}
          onClose={() => setManager(undefined)}
        />
      )}
    </>
  );
}
