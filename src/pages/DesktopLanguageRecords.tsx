import { featureFlags } from '../ai/config/featureFlags';
import { InfoSummary } from './ProjectInfoDetails';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { ObservationEditor } from './ObservationEditor';
import { FormActionBar } from '../components/ui/FormLayout';
import { FormDisclosure } from '../components/ui/FormDisclosure';
import { DirectoryDisclosure } from './DirectoryDisclosure';
import { ObservationTable } from './ObservationTable';
import { useId, useEffect, useRef, useState } from 'react';
import type { Metric, Observation } from '../app/desktopProjectReadPageAccess';
import { DirectoryFooter } from './DirectoryFooter';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import { ProfileFields } from './DesktopLanguageDetails';
import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, useLocale } from '../i18n';
import { metrics as columns } from '../desktop/languageMetrics';
const emptyRecords: Observation[] = [];
export function DesktopLanguageRecords(context: DirectoryContext) {
  const { language, label, editing, edit, save } = context;
  const locale = useLocale();
  const records = language.profile?.observations ?? emptyRecords;
  const inline = featureFlags.desktopProjectInfoLayoutEnabled;
  const Section = inline ? FormDisclosure : DirectoryDisclosure;
  const prefix = useId();
  const [version, reset] = useState(0);
  const previous = useRef(editing);
  const researchOpen = useRef(false);
  const [intent, setIntent] = useState<'edit' | 'prefer' | 'remove'>('edit');
  const restore = useRef<{ kind: Metric; id?: string; existing: Set<string> } | null>(null);
  useEffect(() => {
    const changed = previous.current;
    previous.current = editing;
    if (editing) return;
    if (inline && changed) reset((v) => v + 1);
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
  }, [editing, records, intent, inline]);

  const record = records.find((r) => r.id === editing);
  const kind = record?.kind ?? (editing as Metric);
  function open(key: string, r?: Observation, action: 'edit' | 'prefer' | 'remove' = 'edit') {
    setIntent(action);
    restore.current = {
      kind: r?.kind ?? (key as Metric),
      ...(r ? { id: r.id } : {}),
      existing: new Set(records.map((item) => item.id)),
    };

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
  if (!inline && editing === 'research')
    return (
      <>
        <h2>{t(locale, 'app.directory.research')}</h2>
        <ProfileFields context={context} research />
      </>
    );
  if (editing && (!inline || record))
    return <ObservationEditor {...{ context, kind, record, intent }} />;
  const roles = (['objectLanguages', 'workingLanguages'] as const).filter((role) =>
    context.model.snapshot?.[role].some((row) => row.languageId === language.id),
  );
  const domains = JSON.parse(language.profile?.fields.domains_json ?? '[]') as string[];
  return (
    <>
      <div className={inline ? 'info-title' : 'directory-title'}>
        <h2>{inline ? label : t(locale, 'app.directory.usage')}</h2>
        {inline ? (
          <InfoSummary
            rows={[
              [
                t(locale, 'app.projectInfo.totalRecords'),
                tf(locale, 'app.info.records', { count: records.length }),
              ],
              [
                t(locale, 'app.projectInfo.recent'),
                String(Math.max(0, ...records.map((r) => r.year ?? 0)) || '—'),
              ],
              [
                t(locale, 'app.directory.population'),
                tf(locale, 'app.info.records', {
                  count: records.filter((r) => r.kind === 'population').length,
                }),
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
            <Section
              key={k}
              initial={k === 'population'}
              title={t(locale, `app.directory.${k}`)}
              caption={rows.length ? count : ''}
            >
              {inline ? (
                <fieldset disabled={!!editing && editing !== k} className="directory-fields">
                  <ObservationEditor
                    key={version}
                    context={context}
                    kind={k}
                    formId={prefix + k}
                    begin={() => {
                      if (!editing) open(k);
                    }}
                  />
                </fieldset>
              ) : (
                <div className="directory-tools">
                  <span>
                    {count}
                    {years > 0 && ' · ' + tf(locale, 'app.info.years', { count: years })}
                  </span>
                  <PanelButton variant="ghost" id={'observation-' + k} onClick={() => open(k)}>
                    {t(locale, 'app.directory.addRecord')}
                  </PanelButton>
                </div>
              )}
              {!!rows.length && (
                <fieldset className="directory-fields" disabled={!!editing}>
                  <ObservationTable kind={k} rows={rows} open={open} />
                </fieldset>
              )}
            </Section>
          );
        })}
        <Section
          title={t(locale, 'app.directory.research')}
          caption={new Intl.ListFormat(locale, { style: 'narrow' }).format(domains)}
        >
          {inline ? (
            <fieldset className="directory-fields" disabled={!!editing && editing !== 'research'}>
              <ProfileFields
                key={version}
                context={context}
                research
                inlineForm={prefix + 'research'}
              />
            </fieldset>
          ) : (
            <>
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
            </>
          )}
        </Section>
      </div>
      {inline && !!editing && (
        <FormActionBar
          form={prefix + editing}
          disabled={context.saving}
          cancel={() => {
            edit('');
          }}
          title={t(
            locale,
            editing === 'research' ? 'app.directory.save' : 'app.directory.saveRecord',
          )}
        />
      )}
    </>
  );
}
