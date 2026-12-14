import { useEffect, useRef, useState } from 'react';
import type { Metric, Observation } from '../app/desktopProjectReadPageAccess';
import { DirectoryFooter, type DirectoryContext } from './DesktopLanguageDirectory';
import { ProfileFields, ProfileField, fieldLabel } from './DesktopLanguageDetails';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { t, useLocale } from '../i18n';
import { metrics as columns } from '../desktop/languageMetrics';
const emptyRecords: Observation[] = [];
function numeric(key: string) {
  return key.startsWith('speaker_count') || key === 'literacy_rate';
}
export function RemoveRecord({ remove }: { remove: () => void }) {
  const locale = useLocale();
  const [confirm, setConfirm] = useState(false);
  return confirm ? (
    <div className="directory-row" role="alert">
      {t(locale, 'app.directory.deleteConfirm')}
      <PanelButton onClick={() => setConfirm(false)}>
        {t(locale, 'app.dashboard.cancel')}
      </PanelButton>
      <PanelButton onClick={remove}>{t(locale, 'app.directory.delete')}</PanelButton>
    </div>
  ) : (
    <PanelButton variant="ghost" onClick={() => setConfirm(true)}>
      {t(locale, 'app.directory.delete')}
    </PanelButton>
  );
}
export function DesktopLanguageRecords(context: DirectoryContext) {
  const { language, label, editing, edit, save } = context;
  const locale = useLocale();
  const records = language.profile?.observations ?? emptyRecords;
  const restore = useRef<{ kind: Metric; id?: string; existing: Set<string> } | null>(null);
  useEffect(() => {
    if (editing || !restore.current) return;
    const { kind, id, existing } = restore.current;
    restore.current = null;
    const row = records.find((r) => r.kind === kind && (id ? r.id === id : !existing.has(r.id)));
    const button = document.getElementById('observation-' + (row?.id ?? kind));
    const section = button?.closest('details');
    if (section) section.open = true;
    button?.focus();
  }, [editing, records]);
  const [year, setYear] = useState('');
  const [preferred, setPreferred] = useState(false);
  const record = records.find((r) => r.id === editing);
  const kind = record?.kind ?? (editing as Metric);
  function open(key: string, r?: Observation) {
    restore.current = {
      kind: r?.kind ?? (key as Metric),
      ...(r ? { id: r.id } : {}),
      existing: new Set(records.map((item) => item.id)),
    };
    setYear(String(r?.year ?? ''));
    setPreferred(!!r?.is_preferred);
    edit(key);
  }
  if (editing === 'research')
    return (
      <>
        <h2>{t(locale, 'app.directory.research')}</h2>
        <ProfileFields context={context} research />
      </>
    );
  if (editing)
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const values: Observation['values'] = {};
          for (const key of columns[kind]) {
            const v = String(data.get(key) ?? '').trim();
            values[key] = !v ? null : numeric(key) ? Number(v) : v;
          }
          save({
            action: 'observation',
            value: {
              id: record?.id ?? '',
              year: year ? Number(year) : null,
              source: String(data.get('source')).trim() || null,
              kind,
              is_preferred: preferred ? 1 : 0,
              values,
            },
          });
        }}
      >
        <h2>
          {t(locale, `app.directory.${kind}`)} · {label}
        </h2>
        <div className="directory-grid">
          <FormField label={t(locale, 'app.directory.year')}>
            <input
              type="number"
              min={1}
              max={9999}
              value={year}
              onChange={(e) => setYear(e.target.value)}
            />
          </FormField>
          <FormField label={t(locale, 'app.directory.source')}>
            <input name="source" defaultValue={record?.source ?? ''} />
          </FormField>
          {columns[kind].map((key) =>
            numeric(key) ? (
              <FormField key={key} label={fieldLabel(locale, key)}>
                <input
                  name={key}
                  type="number"
                  min={0}
                  max={kind === 'literacy' ? 100 : Number.MAX_SAFE_INTEGER}
                  step={kind === 'literacy' ? 'any' : 1}
                  defaultValue={record?.values[key] ?? ''}
                />
              </FormField>
            ) : (
              <ProfileField key={key} field={key} value={String(record?.values[key] ?? '')} />
            ),
          )}
        </div>
        <label className="panel-checkbox">
          <input
            type="checkbox"
            checked={preferred}
            onChange={(e) => setPreferred(e.target.checked)}
          />
          {t(locale, 'app.directory.preferred')}
        </label>
        {preferred &&
          records.some(
            (r) =>
              r.id !== editing &&
              r.kind === kind &&
              r.is_preferred &&
              String(r.year ?? '') === year,
          ) && <p role="status">{t(locale, 'app.directory.switch')}</p>}
        {record && (
          <RemoveRecord remove={() => save({ action: 'removeObservation', recordId: record.id })} />
        )}
        <DirectoryFooter cancel={() => edit('')} title={t(locale, 'app.directory.saveRecord')} />
      </form>
    );
  return (
    <>
      <h2>{label}</h2>
      {(Object.keys(columns) as Metric[]).map((k) => {
        const rows = records.filter((r) => r.kind === k);
        return (
          <details key={k} open={k === 'population'}>
            <summary>
              {t(locale, `app.directory.${k}`)} · {rows.length}
            </summary>
            {rows.map((r) => (
              <div className="directory-row" key={r.id}>
                <div>
                  <strong>
                    {r.year ?? t(locale, 'app.directory.unknown')}　{r.source}
                  </strong>{' '}
                  {r.is_preferred === 1 && t(locale, 'app.directory.preferredLabel')}
                  <dl className="directory-grid">
                    {columns[k]
                      .filter((key) => r.values[key] != null)
                      .map((key) => (
                        <ProfileField read key={key} field={key} value={String(r.values[key])} />
                      ))}
                  </dl>
                </div>
                <PanelButton
                  id={'observation-' + r.id}
                  size="compact"
                  variant="ghost"
                  onClick={() => open(r.id, r)}
                >
                  {t(locale, 'app.directory.edit')}
                </PanelButton>
              </div>
            ))}
            <PanelButton id={'observation-' + k} onClick={() => open(k)}>
              {t(locale, 'app.directory.addRecord')}
            </PanelButton>
          </details>
        );
      })}
      <details>
        <summary>{t(locale, 'app.directory.research')}</summary>
        <ProfileFields context={context} research />
        <PanelButton onClick={() => edit('research')}>
          {t(locale, 'app.directory.edit')}
        </PanelButton>
      </details>
    </>
  );
}
