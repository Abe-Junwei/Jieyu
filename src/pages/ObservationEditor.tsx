import { useId, useState } from 'react';
import type { Metric, Observation } from '../app/desktopProjectReadPageAccess';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { DirectoryInput } from './DirectoryInput';
import { DirectoryFooter, DirectoryFormGrid } from './DirectoryFooter';
import { ProfileField, fieldLabel } from './LanguageProfileField';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { DateInput } from '../components/ui/DateInput';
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
    <PanelButton variant="danger-subtle" size="compact" onClick={() => setConfirm(true)}>
      {t(locale, 'app.directory.delete')}
    </PanelButton>
  );
}
export function ObservationEditor({
  context,
  kind,
  record,
  intent,
  formId,
}: {
  context: DirectoryContext;
  kind: Metric;
  record?: Observation | undefined;
  intent?: string;
  formId?: string;
}) {
  const { save, edit, editing, label, language } = context;
  const locale = useLocale();
  // The save result reaches the still-mounted form before the directory refresh closes it.
  // Compare with the records the user started editing, never with the newly saved row.
  const [recordsAtOpen] = useState(() => language.profile?.observations ?? emptyRecords);
  const yearId = useId();
  const yearLabel = t(locale, 'app.directory.year');
  const [year, setYear] = useState(
    record?.year == null ? '' : String(record.year).padStart(4, '0'),
  );
  const [touched, setTouched] = useState(false);
  const invalidYear = !!year && !/^(?!0+$)[0-9]{1,4}$/.test(year);
  const yearError = touched && invalidYear;
  const numericYear = year ? Number(year) : null;
  const [preferred, setPreferred] = useState(intent === 'prefer' || !!record?.is_preferred);
  return (
    <form
      data-project-close-draft={true}
      id={formId}
      onKeyDownCapture={protectCompositionEnter}
      onSubmit={(e) => {
        e.preventDefault();
        if (!editing || (formId && editing !== (record?.id ?? kind))) return;
        if (invalidYear) {
          setTouched(true);
          document.getElementById(yearId)?.focus();
          return;
        }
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
            year: numericYear,
            source: String(data.get('source')).trim() || null,
            kind,
            is_preferred: preferred ? 1 : 0,
            values,
          },
        });
      }}
    >
      {!formId && (
        <h2>
          {t(locale, `app.directory.${kind}`)} · {label}
        </h2>
      )}
      <DirectoryFormGrid>
        <FormField
          label={yearLabel}
          htmlFor={yearId}
          error={
            yearError ? (
              <span id={yearId + '-error'}>
                {tf(locale, 'app.directory.rangeError', { min: 1, max: 9999 })}
              </span>
            ) : null
          }
        >
          <DateInput
            id={yearId}
            label={yearLabel}
            precision="year"
            inputMode="numeric"
            value={year}
            aria-invalid={yearError}
            aria-describedby={yearError ? yearId + '-error' : undefined}
            onValidate={() => setTouched(true)}
            onChange={setYear}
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
      </DirectoryFormGrid>
      <label className="panel-checkbox">
        <input
          type="checkbox"
          checked={preferred}
          onChange={(e) => setPreferred(e.target.checked)}
        />
        {t(locale, 'app.directory.preferred')}
      </label>
      {preferred &&
        recordsAtOpen.some(
          (r) =>
            r.id !== record?.id &&
            r.kind === kind &&
            r.is_preferred &&
            !invalidYear &&
            r.year === numericYear,
        ) && <p role="status">{t(locale, 'app.directory.switch')}</p>}
      {record && !formId && (
        <RemoveRecord remove={() => save({ action: 'removeObservation', recordId: record.id })} />
      )}
      {!formId && (
        <DirectoryFooter cancel={() => edit('')} title={t(locale, 'app.directory.saveRecord')} />
      )}
    </form>
  );
}
