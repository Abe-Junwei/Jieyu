import { useEffect, useRef, useState } from 'react';
import { ContextMenu } from '../components/ContextMenu';
import { PanelButton, PanelMoreButton } from '../components/ui/PanelButton';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { ruleTable } from '../utils/orthographyTable';
import { t, tf, useLocale } from '../i18n';
import type {
  CustomFieldDefinition,
  ProjectOrthography,
  ProjectBridge,
} from '../app/desktopProjectReadPageAccess';
import type { DirectoryContext } from './projectDirectoryTypes';
import { dashboardTitle } from './desktopDashboardDisplay';
import { RuleEditor } from './RuleEditor';
import type { Mapping, RuleSample } from '../utils/orthographyTable';
import '../styles/pages/orthography-rules.css';

export function RuleActions({ context }: { context: DirectoryContext }) {
  const locale = useLocale(),
    ref = useRef<HTMLButtonElement>(null);
  const [point, set] = useState<{ x: number; y: number } | null>(null);
  return (
    <>
      <PanelMoreButton
        ref={ref}
        data-remove-scheme
        disabled={context.model.recordOpen}
        aria-expanded={!!point}
        onClick={(e) => {
          const b = e.currentTarget.getBoundingClientRect();
          set({ x: b.left, y: b.bottom });
        }}
      >
        {t(locale, 'app.projectInfo.more')}
      </PanelMoreButton>
      {point && (
        <ContextMenu
          {...point}
          onClose={() => {
            set(null);
            ref.current?.focus();
          }}
          items={[
            { label: t(locale, 'app.rules.title'), onClick: () => context.edit('rules') },
            {
              label: t(locale, 'app.directory.removeScheme'),
              danger: true,
              separatorBefore: true,
              onClick: () => context.edit('removeScheme'),
            },
          ]}
        />
      )}
    </>
  );
}

type Props = {
  source: ProjectOrthography;
  schemes: ProjectOrthography[];
  context: DirectoryContext;
};
export type RuleRow = ProjectBridge & {
  rules: { mappings: Mapping[] };
  sampleCases: RuleSample[];
  status: 'draft' | 'active';
};
export function RulePanel({ source, schemes, context }: Props) {
  const locale = useLocale(),
    { sessionId, edit, editing, run, client } = context;
  const [data, set] = useState<{ rows: RuleRow[]; required: CustomFieldDefinition[] } | null>(null);
  const [failed, fail] = useState(false),
    [retry, reload] = useState(0);
  const [api] = useState(client);
  useEffect(() => {
    let live = true;
    void Promise.all([api.listBridges(sessionId), api.listCustomFieldDefinitions(sessionId)])
      .then(([list, defs]) => {
        if (live)
          set({
            rows: list.filter(
              (b): b is RuleRow =>
                b.engine === 'table-map' &&
                b.sourceOrthographyId === source.id &&
                (b.status === 'active' || b.status === 'draft'),
            ),
            required: defs.filter((d) => d.required && d.targetType === 'orthography-bridge'),
          });
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, [api, sessionId, source.id, retry]);
  const targets = schemes.filter((s) => s.id !== source.id);
  const row = data?.rows.find((b) => editing === 'rules/' + b.id);
  const required = data?.required.filter((d) => !row || row.missingRequired.includes(d.id)) ?? [];
  function save(
    target: ProjectOrthography,
    mappings: Mapping[],
    sampleCases: RuleSample[],
    status: 'active' | 'draft',
    row: RuleRow | undefined,
    fieldValues: Record<string, unknown> = {},
  ) {
    const input = {
      engine: 'table-map' as const,
      status,
      sourceOrthographyId: source.id,
      targetOrthographyId: target.id,
      sourceRevision: source.revision!,
      targetRevision: target.revision!,
      rules: { mappings },
      sampleCases,
    };
    run(async (operationId) => {
      if (row)
        await client.updateBridge(
          sessionId,
          {
            ...input,
            id: row.id,
            expectedRevision: row.revision,
            ...(status === 'active' || Object.keys(fieldValues).length
              ? {
                  fieldValues,
                  definitionRevisions: required.map((d) => ({
                    definitionId: d.id,
                    revision: d.revision,
                  })),
                }
              : {}),
          },
          operationId,
        );
      else
        await client.createBridge(
          sessionId,
          {
            ...input,
            fieldValues,
            definitionRevisions: data!.required.map((d) => ({
              definitionId: d.id,
              revision: d.revision,
            })),
          },
          operationId,
        );
      return {
        rulesSaved:
          status === 'active' ? 'enabled' : row?.status === 'active' ? 'disabled' : 'saved',
      };
    });
  }
  if (data && (row || editing === 'rules/new'))
    return <RuleEditor {...{ source, targets, context, row, save, required, rows: data.rows }} />;
  return (
    <div className="rule-panel">
      <PanelButton variant="ghost" onClick={() => edit('', '[data-remove-scheme]')}>
        <JieyuIcon name="ChevronLeft" />
        {t(locale, 'app.rules.back')}
      </PanelButton>
      <div className="rule-heading">
        <h2>{t(locale, 'app.rules.title')}</h2>
        <PanelButton
          variant="subtle"
          disabled={!data || !targets.length}
          onClick={() => edit('rules/new')}
        >
          {t(locale, 'app.rules.new')}
        </PanelButton>
      </div>
      <p>
        {context.label} / {dashboardTitle(source.name, locale)}
      </p>
      {failed ? (
        <div role="alert">
          {t(locale, 'app.directory.error')}
          <PanelButton
            onClick={() => {
              fail(false);
              reload((v) => v + 1);
            }}
          >
            {t(locale, 'app.directory.retry')}
          </PanelButton>
        </div>
      ) : (
        data &&
        (!data.rows.length ? (
          <p>{t(locale, targets.length ? 'app.rules.empty' : 'app.rules.missing')}</p>
        ) : (
          <table>
            <thead>
              <tr>
                {(['target', 'count', 'cases', 'state'] as const).map((k) => (
                  <th key={k}>{t(locale, `app.rules.${k}`)}</th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {data.rows.map((b) => {
                const target = targets.find((v) => v.id === b.targetOrthographyId);
                if (!target)
                  return (
                    <tr key={b.id}>
                      <td colSpan={5}>{t(locale, 'app.rules.stale')}</td>
                    </tr>
                  );
                const { actual } = ruleTable(b.rules, b.sampleCases, target.fields?.normalization);
                const mismatches = b.sampleCases.filter(
                  (s, i) => !actual[i] || s.expectedOutput !== actual[i],
                ).length;
                return (
                  <tr key={b.id}>
                    <td>{dashboardTitle(target.name, locale)}</td>
                    <td>{b.rules.mappings.length}</td>
                    <td data-failed={mismatches > 0}>
                      {b.sampleCases.length
                        ? tf(locale, mismatches ? 'app.rules.failed' : 'app.rules.passed', {
                            count: String(mismatches || actual.length),
                          })
                        : '—'}
                    </td>
                    <td>{t(locale, `app.rules.${b.status}`)}</td>
                    <td>
                      {b.status === 'active' &&
                        (b.referenced ? (
                          <small>{t(locale, 'app.rules.linked')}</small>
                        ) : (
                          <PanelButton
                            variant="subtle"
                            size="compact"
                            onClick={() =>
                              save(target, b.rules.mappings, b.sampleCases, 'draft', b)
                            }
                          >
                            {t(locale, 'app.rules.deactivate')}
                          </PanelButton>
                        ))}
                      <PanelButton
                        variant="subtle"
                        size="compact"
                        onClick={() => edit('rules/' + b.id)}
                      >
                        {t(locale, 'app.directory.edit')}
                      </PanelButton>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ))
      )}
    </div>
  );
}
