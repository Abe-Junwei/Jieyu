import { useDesktopFormToast } from '../hooks/desktop/useDesktopFormToast';
import { buildOrthographyPreviewTextProps } from '../utils/layerDisplayStyle';
import { FormField } from '../components/ui/FormField';
import { useState, useMemo, useRef } from 'react';
import { ContextMenu } from '../components/ContextMenu';
import { PanelButton } from '../components/ui/PanelButton';
import { IconTipButton } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { DesktopCustomFields } from '../components/desktop/DesktopCustomFields';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { t, tf, useLocale } from '../i18n';
import type {
  CustomFieldDefinition,
  ProjectOrthography,
} from '../app/desktopProjectReadPageAccess';
import { validDesktopFields } from './desktopCustomFieldDraft';
import { dashboardTitle } from './desktopDashboardDisplay';
import type { DirectoryContext } from './projectDirectoryTypes';
import type { RuleRow } from './RulePanel';
import { ruleTable, type Mapping, type RuleSample } from '../utils/orthographyTable';

function RowActions({
  index,
  last,
  move,
}: {
  index: number;
  last: boolean;
  move: (offset: number) => void;
}) {
  const locale = useLocale(),
    ref = useRef<HTMLButtonElement>(null);
  const [point, set] = useState<{ x: number; y: number } | null>(null);
  return (
    <>
      <button
        type="button"
        className="icon-btn"
        ref={ref}
        aria-label={tf(locale, 'app.rules.more', { index: String(index + 1) })}
        aria-expanded={!!point}
        aria-haspopup="menu"
        onClick={(e) => {
          const b = e.currentTarget.getBoundingClientRect();
          set({ x: b.left, y: b.bottom });
        }}
      >
        <JieyuIcon name="EllipsisVertical" />
      </button>
      {point && (
        <ContextMenu
          {...point}
          onClose={() => {
            set(null);
            ref.current?.focus();
          }}
          items={[
            {
              label: t(locale, 'app.desktopTranscription.layerMoveUp'),
              disabled: index === 0,
              onClick: () => move(-1),
            },
            {
              label: t(locale, 'app.desktopTranscription.layerMoveDown'),
              disabled: last,
              onClick: () => move(1),
            },
            { label: t(locale, 'app.directory.delete'), onClick: () => move(0) },
          ]}
        />
      )}
    </>
  );
}
type Props = {
  source: ProjectOrthography;
  targets: ProjectOrthography[];
  rows: RuleRow[];
  row: RuleRow | undefined;
  context: DirectoryContext;
  required: CustomFieldDefinition[];
  save: (
    target: ProjectOrthography,
    mappings: Mapping[],
    samples: RuleSample[],
    status: 'active' | 'draft',
    row: RuleRow | undefined,
    fields: Record<string, unknown>,
  ) => void;
};
export function RuleEditor({ context, source, targets, rows, row, required, save }: Props) {
  const locale = useLocale();
  const [id, select] = useState(row?.targetOrthographyId ?? targets[0]?.id);
  const [maps, update] = useState<Mapping[]>(row?.rules.mappings ?? [{ from: '', to: '' }]);
  const [samples, change] = useState<RuleSample[]>(row?.sampleCases ?? []);
  const [trial, tryText] = useState(''),
    [values, setValues] = useState<Record<string, unknown>>({});
  const [attempt, check] = useState(0);
  const target = targets.find((v) => v.id === id);
  const active = row?.status === 'active';
  const { showToast, clearToast } = useDesktopFormToast();
  const conflict = rows.find(
    (b) => b.id !== row?.id && b.targetOrthographyId === id && b.status === 'active',
  );
  const form = target?.fields?.normalization;
  const [editingSample, setEditingSample] = useState<number>();
  const [missing, setMissing] = useState<RuleSample>();
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const table = useMemo(() => {
    try {
      const complete = samples.filter((sample) => sample.input !== '');
      const compiled = ruleTable({ mappings: maps }, complete, form);
      let index = 0;
      const actual = samples.map((sample) => (sample.input ? compiled.actual[index++] : undefined));
      return { ...compiled, actual };
    } catch {
      return null;
    }
  }, [maps, samples, form]);
  const checked = (i: number) => editingSample !== i && table?.actual[i] !== undefined;
  const mismatch = (sample: RuleSample, i: number) =>
    checked(i) && table?.actual[i] !== sample.expectedOutput;
  const failed = samples.filter(mismatch).length;
  const count = samples.filter((_, i) => checked(i)).length;
  const editSample = (index: number, patch: Partial<RuleSample>) => {
    setEditingSample(index);
    change(samples.map((v, j) => (index === j ? { ...v, ...patch } : v)));
  };
  const trialResult = table?.evaluate(trial);
  const result = trialResult?.output;
  const hint = (count?: number) =>
    count ? <small>{tf(locale, 'app.rules.unmatched', { count: String(count) })}</small> : null;
  const submit = (status: 'active' | 'draft') => {
    setEditingSample(undefined);
    const first = samples.findIndex((s) => !s.input);
    setMissing(samples[first]);
    if (first !== -1) {
      inputs.current[first]?.focus();
      return;
    }
    check((n) => n + 1);
    if (
      !target ||
      !table ||
      ((!row || status === 'active' || Object.keys(values).length > 0) &&
        !validDesktopFields(required, values)) ||
      (status === 'active' && !table.valid)
    )
      return;
    if (status === 'active' && conflict) {
      showToast(
        t(locale, conflict.referenced ? 'app.rules.conflictLinked' : 'app.rules.conflict'),
        'error',
      );
      return;
    }
    clearToast();
    save(target, table.rules.mappings, table.sampleCases, status, row, values);
  };
  function move(index: number, offset: number) {
    const next = [...maps];
    const [item] = next.splice(index, 1);
    if (offset) next.splice(index + offset, 0, item!);
    update(next);
  }
  const label = (key: 'from' | 'to' | 'input' | 'expected' | 'actual', i: number) =>
    t(locale, `app.rules.${key}`) + ' ' + (i + 1);
  return (
    <form
      className="rule-panel"
      data-project-close-draft="true"
      onKeyDown={protectCompositionEnter}
      onSubmit={(event) => {
        event.preventDefault();
        submit(active ? 'active' : 'draft');
      }}
    >
      <small>
        {context.label} / {t(locale, 'app.rules.title')}
      </small>
      <h2>
        {t(locale, row ? 'app.rules.edit' : 'app.rules.new')}{' '}
        {row && <small>{t(locale, `app.rules.${row.status}`)}</small>}
      </h2>
      <div className="rule-direction">
        <FormField label={t(locale, 'app.rules.source')}>
          <input className="panel-input" readOnly value={dashboardTitle(source.name, locale)} />
        </FormField>
        <span>→</span>
        <FormField label={t(locale, 'app.rules.target')}>
          <select
            className="panel-input"
            value={id}
            onChange={(e) => {
              clearToast();
              select(e.target.value);
            }}
          >
            {targets.map((v) => (
              <option key={v.id} value={v.id}>
                {dashboardTitle(v.name, locale)}
              </option>
            ))}
          </select>
        </FormField>
      </div>
      {(form === 'NFKC' || form === 'NFKD') && <p>{t(locale, 'app.rules.compat')}</p>}
      <div className="rule-grid">
        <section className="rule-maps">
          <div className="rule-heading">
            <h3>{t(locale, 'app.rules.table')}</h3>
            <IconTipButton type="button" className="icon-btn" label={t(locale, 'app.rules.help')}>
              <JieyuIcon name="CircleHelp" />
            </IconTipButton>
            <PanelButton
              variant="subtle"
              size="compact"
              onClick={() => update([...maps, { from: '', to: '' }])}
            >
              {t(locale, 'app.rules.add')}
            </PanelButton>
          </div>
          <div className="rule-pair">
            <span />
            <span>{t(locale, 'app.rules.from')}</span>
            <span>{t(locale, 'app.rules.to')}</span>
          </div>
          {maps.map((m, i) => {
            const duplicate = maps.findIndex(
              (v, j) => j < i && v.from.normalize() === m.from.normalize() && v.to !== m.to,
            );
            return (
              <div key={i} className="rule-pair">
                <span>{i + 1}</span>
                {(['from', 'to'] as const).map((k) => (
                  <input
                    key={k}
                    className="panel-input"
                    aria-label={label(k, i)}
                    required={k === 'from'}
                    aria-invalid={duplicate >= 0}
                    value={m[k]}
                    onChange={(e) =>
                      update(maps.map((v, j) => (i === j ? { ...v, [k]: e.target.value } : v)))
                    }
                  />
                ))}
                <RowActions
                  index={i}
                  last={i === maps.length - 1}
                  move={(offset) => move(i, offset)}
                />
                {duplicate >= 0 && (
                  <small role="alert">
                    {tf(locale, 'app.rules.duplicate', { index: String(duplicate + 1) })}
                  </small>
                )}
              </div>
            );
          })}
        </section>
        <section className="rule-try">
          <h3>{t(locale, 'app.rules.try')}</h3>
          <FormField label={t(locale, 'app.rules.input')}>
            <input
              className="panel-input"
              value={trial}
              onChange={(e) => tryText(e.target.value)}
              {...buildOrthographyPreviewTextProps(undefined, {
                fontFamily: source.fields?.font ?? '',
              })}
            />
          </FormField>
          <FormField label={t(locale, 'app.rules.result')}>
            <input
              readOnly
              className="panel-input"
              value={trial && result === '' ? t(locale, 'app.rules.emptyOutput') : (result ?? '')}
              {...buildOrthographyPreviewTextProps(undefined, {
                fontFamily: target?.fields?.font ?? '',
              })}
            />
          </FormField>
        </section>
      </div>
      {hint(trialResult?.unmatched)}
      <div className="rule-heading">
        <h3>{t(locale, 'app.rules.samples')}</h3>
        {hint(table?.unmatched)}
        {count > 0 && (
          <small role="status" data-failed={!!failed}>
            {tf(locale, failed ? 'app.rules.failed' : 'app.rules.passed', {
              count: String(failed || count),
            })}
          </small>
        )}
        <PanelButton
          variant="subtle"
          size="compact"
          onClick={() => change([...samples, { input: '', expectedOutput: '' }])}
        >
          {t(locale, 'app.rules.sample')}
        </PanelButton>
      </div>
      {samples.length > 0 && (
        <div className="rule-case">
          <span />
          <span>{t(locale, 'app.rules.input')}</span>
          <span>{t(locale, 'app.rules.expected')}</span>
          <span>{t(locale, 'app.rules.actual')}</span>
        </div>
      )}
      {samples.map((s, i) => (
        <div
          key={i}
          className="rule-case"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setEditingSample(undefined);
          }}
        >
          <span>{i + 1}</span>
          <input
            ref={(node) => {
              inputs.current[i] = node;
            }}
            aria-required="true"
            aria-invalid={missing === s}
            className="panel-input"
            aria-label={label('input', i)}
            value={s.input}
            onChange={(e) => editSample(i, { input: e.target.value })}
          />
          <input
            className="panel-input"
            aria-label={label('expected', i)}
            aria-invalid={mismatch(s, i)}
            value={s.expectedOutput}
            onChange={(e) => editSample(i, { expectedOutput: e.target.value })}
          />
          <input
            className="panel-input"
            aria-label={label('actual', i)}
            readOnly
            value={table?.actual[i] ?? ''}
          />
          <PanelButton
            variant="subtle"
            size="compact"
            aria-label={t(locale, 'app.directory.delete') + ' ' + (i + 1)}
            onClick={() => {
              setEditingSample(undefined);
              change(samples.filter((_, j) => i !== j));
            }}
          >
            {t(locale, 'app.directory.delete')}
          </PanelButton>
        </div>
      ))}
      {missing && samples.includes(missing) && (
        <p role="alert">{t(locale, 'app.rules.missingSample')}</p>
      )}
      {!table && attempt > 0 && <p role="alert">{t(locale, 'app.rules.invalid')}</p>}
      {required.length > 0 && (
        <DesktopCustomFields
          host={context.host}
          sessionId={context.sessionId}
          definitions={required}
          values={values}
          onChange={setValues}
          disabled={context.saving}
          inlineErrors
          validationAttempt={attempt}
        />
      )}
      <footer className="form-action-bar">
        <div>
          {active && (
            <>
              <PanelButton
                variant="subtle"
                size="compact"
                disabled={row.referenced}
                onClick={() => submit('draft')}
              >
                {t(locale, 'app.rules.deactivate')}
              </PanelButton>
              {row.referenced && <small>{t(locale, 'app.rules.linked')}</small>}
            </>
          )}
        </div>
        <PanelButton
          variant="ghost"
          data-form-command="cancel"
          onClick={() => context.edit('rules')}
        >
          {t(locale, 'app.dashboard.cancel')}
        </PanelButton>
        {!active && (
          <PanelButton data-form-command="submit" type="submit">
            {t(locale, 'app.rules.save')}
          </PanelButton>
        )}
        <PanelButton
          variant="primary"
          disabled={!target || !table?.valid}
          {...(active
            ? { 'data-form-command': 'submit', type: 'submit' as const }
            : { onClick: () => submit('active') })}
        >
          {t(locale, active ? 'app.directory.save' : 'app.rules.enable')}
        </PanelButton>
      </footer>
    </form>
  );
}
