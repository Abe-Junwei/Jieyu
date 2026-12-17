import { featureFlags } from '../ai/config/featureFlags';
import { InfoSummary } from './ProjectInfoDetails';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { DirectoryInput } from './DirectoryInput';
import { DirectoryDisclosure } from './DirectoryDisclosure';
import { ObservationTable } from './ObservationTable';
import { useEffect, useRef, useState } from 'react';
import type { Metric, Observation } from '../app/desktopProjectReadPageAccess';
import { DirectoryFooter } from './DirectoryFooter';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import { ProfileFields } from './DesktopLanguageDetails';
import { ProfileField, fieldLabel } from './LanguageProfileField';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { t, tf, useLocale } from '../i18n';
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
      <PanelButton variant="danger" onClick={remove}>
        {t(locale, 'app.directory.delete')}
      </PanelButton>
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
  const researchOpen = useRef(false);
  const [intent, setIntent] = useState<'edit' | 'prefer' | 'remove'>('edit');
  const restore = useRef<{ kind: Metric; id?: string; existing: Set<string> } | null>(null);
  useEffect(() => {
    if (editing) return;
    if (researchOpen.current) {
      researchOpen.current = false;
      const button = document.getElementById('research-edit');
      const details = button?.closest('details');
      if (details) details.open = true;
      button?.focus();
    }
    if (!restore.current) return;
    const { kind, id, existing } = restore.current;
    restore.current = null;
    const row = records.find((r) => r.kind === kind && (id ? r.id === id : !existing.has(r.id)));
    const button =
      (row && document.getElementById('observation-' + intent + '-' + row.id)) ??
      document.getElementById('observation-' + (row?.id ?? kind));
    const section = button?.closest('details');
    if (section) section.open = true;
    button?.focus();
  }, [editing, records, intent]);
  const [year, setYear] = useState('');
  const [preferred, setPreferred] = useState(false);
  const record = records.find((r) => r.id === editing);
  const kind = record?.kind ?? (editing as Metric);
  function open(key: string, r?: Observation, action: 'edit' | 'prefer' | 'remove' = 'edit') {
    setIntent(action);
    restore.current = {
      kind: r?.kind ?? (key as Metric),
      ...(r ? { id: r.id } : {}),
      existing: new Set(records.map((item) => item.id)),
    };
    setYear(String(r?.year ?? ''));
    setPreferred(action === 'prefer' || !!r?.is_preferred);
    edit(key);
  }
  if (record && intent === 'remove')
    return (
      <form
        onKeyDownCapture={protectCompositionEnter}
        onSubmit={(e) => {
          e.preventDefault();
          save({ action: 'removeObservation', recordId: record.id });
        }}
      >
        <h2>{t(locale, 'app.directory.deleteConfirm')}</h2>
        <p>
          {[
            label,
            t(locale, `app.directory.${record.kind}`),
            record.year ?? t(locale, 'app.directory.unknown'),
            record.source,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <DirectoryFooter cancel={() => edit('')} title={t(locale, 'app.directory.delete')} />
      </form>
    );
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
        onKeyDownCapture={protectCompositionEnter}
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
            <DirectoryInput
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
                <DirectoryInput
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
  const roles = (['objectLanguages', 'workingLanguages'] as const).filter((role) =>
    context.model.snapshot?.[role].some((row) => row.languageId === language.id),
  );
  const domains = JSON.parse(language.profile?.fields.domains_json ?? '[]') as string[];
  return (
    <>
      <div className="directory-title">
        <h2>{t(locale, 'app.directory.usage')}</h2>
        {featureFlags.desktopProjectInfoLayoutEnabled ? (
          <InfoSummary
            rows={[
              [t(locale, 'app.metadata.projectLanguages'), label],
              [
                t(locale, 'app.directory.role'),
                roles.map((role) => t(locale, `app.workspace.${role}`)).join(' · '),
              ],
              [
                t(locale, 'app.directory.usage'),
                tf(locale, 'app.info.records', { count: records.length }),
              ],
              [
                t(locale, 'app.projectInfo.recent'),
                String(Math.max(0, ...records.map((r) => r.year ?? 0)) || '—'),
              ],
            ]}
          />
        ) : (
          <p>{[label, ...roles.map((role) => t(locale, `app.workspace.${role}`))].join(' · ')}</p>
        )}
      </div>
      <div className="directory-groups">
        {(Object.keys(columns) as Metric[]).map((k) => {
          const rows = records.filter((r) => r.kind === k);
          const years = new Set(rows.flatMap((r) => (r.year == null ? [] : [r.year]))).size;
          const count = tf(locale, 'app.info.records', { count: rows.length });
          return (
            <DirectoryDisclosure
              key={k}
              initial={k === 'population'}
              title={t(locale, `app.directory.${k}`)}
              caption={rows.length ? count : ''}
            >
              <div className="directory-tools">
                <span>
                  {count}
                  {years > 0 && ' · ' + tf(locale, 'app.info.years', { count: years })}
                </span>
                <PanelButton variant="ghost" id={'observation-' + k} onClick={() => open(k)}>
                  {t(locale, 'app.directory.addRecord')}
                </PanelButton>
              </div>
              {!!rows.length && <ObservationTable kind={k} rows={rows} open={open} />}
            </DirectoryDisclosure>
          );
        })}
        <DirectoryDisclosure
          title={t(locale, 'app.directory.research')}
          caption={new Intl.ListFormat(locale, { style: 'narrow' }).format(domains)}
        >
          <div className="directory-tools">
            <span>{t(locale, 'app.info.currentData')}</span>
            <PanelButton
              id="research-edit"
              variant="ghost"
              size="compact"
              onClick={() => {
                researchOpen.current = true;
                edit('research');
              }}
            >
              {t(locale, 'app.directory.edit')}
            </PanelButton>
          </div>
          <ProfileFields context={context} research />
        </DirectoryDisclosure>
      </div>
    </>
  );
}
