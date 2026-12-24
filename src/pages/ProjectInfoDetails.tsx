import { useState, useEffect, type ReactNode } from 'react';
import { createDesktopClient, type ProjectOverview } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { PanelButton } from '../components/ui/PanelButton';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { FormField } from '../components/ui/FormField';
import { FormDisclosure } from '../components/ui/FormDisclosure';
import { FormGrid } from '../components/ui/FormLayout';
import { t, useLocale } from '../i18n';
import { useLocalStorage } from '../hooks/ui/useLocalStorage';
import { CreationStamp } from './desktopMetadataSections';
import { dashboardTitle } from './desktopDashboardDisplay';
import { shownLanguageNames } from './shownLanguageNames';
import { ContentRows } from './ProjectBasicInfo';
import { ProjectModuleSummaries, type SummaryData } from './ProjectModuleSummaries';
import { ProjectColumns } from './ProjectColumns';
import type { InfoModel, InfoTab } from './ProjectInfoWorkspace';
export function InfoSummary({ rows }: { rows: string[][] }) {
  return (
    <dl className="info-summary">
      {rows.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
type Props = {
  model: InfoModel;
  summary: SummaryData;
  host: DesktopReadHost;
  sessionId: string;
  tab: 'basic' | 'custom';
  items: { label: string; id: InfoTab; caption: string }[];
  go: (id: InfoTab) => void;
  footer: ReactNode;
  custom: ReactNode;
  onLocation: () => void;
};
export function ProjectInfoDetails({
  model,
  summary,
  host,
  sessionId,
  tab,
  items,
  go,
  footer,
  custom,
  onLocation,
}: Props) {
  const locale = useLocale();
  const [width, setWidth] = useLocalStorage<number | null>('jieyu.projectInfo.width.project', null);
  const [overview, setOverview] = useState<ProjectOverview | null>();
  const [retry, reload] = useState(0);
  useEffect(() => {
    let current = true;
    void createDesktopClient({ desktopCall: host.desktopCall })
      .getProjectOverview(sessionId)
      .then(
        (data) => {
          if (current) setOverview(data);
        },
        () => {
          if (current) setOverview(null);
        },
      );
    return () => {
      current = false;
    };
  }, [sessionId, host.desktopCall, retry, model.snapshot]);
  const snapshot = model.snapshot!;
  const disabled = model.busy || model.unknown || !!model.conflict;
  const missing = model.validationAttempt > 0 && !model.name.trim();
  const name = dashboardTitle(snapshot.title, locale);
  const working = t(locale, 'app.workspace.workingLanguages');
  const shownNames = (ids: string[]) =>
    shownLanguageNames(
      { nodes: model.nodes, displays: snapshot.languageDisplays ?? [] },
      ids,
      locale,
    );
  const labels = (role: 'objectLanguages' | 'workingLanguages') => {
    const ids = snapshot[role].map((row) => row.languageId);
    const shown = shownNames(ids);
    return ids
      .map((id) => shown.get(id) ?? model.catalog.find((l) => l.draftId === id)?.label)
      .join(' · ');
  };
  const workingCaption = () => {
    const shown = shownNames(model.lists.working.map((row) => row.language.draftId));
    return model.lists.working
      .map((row) => shown.get(row.language.draftId) ?? row.language.label)
      .join(' · ');
  };
  return (
    <ProjectColumns catalog narrowDetail width={width ?? undefined} setWidth={setWidth}>
      <aside className="info-index">
        <header>
          <h2>{name}</h2>
        </header>
        {tab === 'basic' ? (
          <ProjectModuleSummaries {...summary} {...{ items, model, labels }} />
        ) : (
          items
            .filter((item) => item.id !== tab)
            .map((item) => (
              <PanelButton
                key={item.id}
                variant="subtle"
                onClick={() => go(item.id)}
                disabled={model.busy || model.unknown}
              >
                <span>
                  {item.label}
                  <small>{item.caption || name}</small>
                </span>
                <JieyuIcon name="ChevronRight" />
              </PanelButton>
            ))
        )}
      </aside>
      <div className="info-detail" key={tab}>
        <div className="info-title">
          <h2>{items.find((i) => i.id === tab)?.label}</h2>
          <InfoSummary
            rows={
              tab === 'basic'
                ? [
                    [t(locale, 'app.workspace.objectLanguages'), labels('objectLanguages')],
                    [working, labels('workingLanguages')],
                    [t(locale, 'app.directory.orthographies'), String(model.schemes.length)],
                    [
                      t(locale, 'app.directory.distribution'),
                      items.find((i) => i.id === 'distribution')?.caption ?? '',
                    ],
                  ]
                : [
                    [t(locale, 'app.projectInfo.scope'), t(locale, 'app.projectInfo.project')],
                    [t(locale, 'app.projectInfo.fieldCount'), String(model.definitions.length)],
                    [
                      t(locale, 'app.projectInfo.filled'),
                      String(
                        model.definitions.filter((d) => snapshot.fieldValues[d.id] != null).length,
                      ),
                    ],
                  ]
            }
          />
        </div>
        {tab === 'custom' ? (
          <FormDisclosure initial title={t(locale, 'app.projectInfo.projectFields')}>
            {custom}
          </FormDisclosure>
        ) : (
          <>
            <FormDisclosure title={t(locale, 'app.projectInfo.profile')} initial>
              <FormGrid>
                <FormField
                  label={t(locale, 'app.metadata.name')}
                  htmlFor="metadata-name"
                  error={missing ? t(locale, 'app.metadata.nameRequired') : undefined}
                >
                  <input
                    id="metadata-name"
                    aria-invalid={missing}
                    disabled={disabled}
                    value={model.name}
                    onChange={(e) => model.setName(e.target.value)}
                  />
                </FormField>
                <FormField
                  span="double"
                  label={t(locale, 'app.dashboard.location')}
                  htmlFor="metadata-location"
                >
                  <div className="creation-location">
                    <input id="metadata-location" readOnly value={model.location} />
                    <PanelButton
                      variant="subtle"
                      data-metadata-return="location"
                      onClick={onLocation}
                    >
                      {t(locale, 'app.dashboard.path')}
                    </PanelButton>
                  </div>
                </FormField>
              </FormGrid>
              <CreationStamp
                value={overview?.project.createdAt ?? snapshot.createdAt}
                locale={locale}
              />
            </FormDisclosure>
            <FormDisclosure title={working} initial caption={workingCaption()}>
              <div className="info-working">
                <WorkingLanguages model={model} disabled={disabled} />
                <PanelButton
                  variant="subtle"
                  disabled={model.busy || model.unknown}
                  onClick={() => go('languages')}
                >
                  {t(locale, 'app.projectInfo.manage')}
                </PanelButton>
              </div>
            </FormDisclosure>
            <FormDisclosure
              title={t(locale, 'app.projectInfo.description')}
              caption={model.description.trim() ? t(locale, 'app.projectInfo.filled') : ''}
            >
              <textarea
                className="input"
                aria-label={t(locale, 'app.metadata.description')}
                rows={4}
                disabled={disabled}
                value={model.description}
                onChange={(e) => model.setDescription(e.target.value)}
              />
            </FormDisclosure>
            <FormDisclosure title={t(locale, 'app.info.contents')}>
              {overview ? (
                <section className="project-summary">
                  <ContentRows data={overview} includeSummary={false} />
                </section>
              ) : overview === null ? (
                <PanelButton variant="subtle" icon="RotateCcw" onClick={() => reload((i) => i + 1)}>
                  {t(locale, 'app.directory.retry')}
                </PanelButton>
              ) : (
                t(locale, 'app.workspace.loading')
              )}
            </FormDisclosure>
          </>
        )}
        {footer}
      </div>
    </ProjectColumns>
  );
}

function WorkingLanguages({ model, disabled }: { model: InfoModel; disabled: boolean }) {
  const saved = model.snapshot!.workingLanguages;
  const original = new Map(saved.map((row, i) => [row.languageId, i]));
  const rank = (id: string) => original.get(id) ?? saved.length;
  return model.catalog.map((language) => {
    const id = language.draftId;
    const node = model.nodes.find((n) => n.id === id);
    const current = model.lists.working;
    const checked = current.some((r) => r.language.draftId === id);
    if (!node || (node.parentId && !original.has(id))) return null;
    const related = node.parentId || model.nodes.some((n) => n.parentId === id);
    const onlyRole = related && !model.lists.object.some((r) => r.language.draftId === id);
    const locked = checked && (current.length === 1 || !!onlyRole);
    return (
      <label className="panel-checkbox" key={id}>
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled || locked}
          onChange={() => {
            const working = checked
              ? current.filter((row) => row.language.draftId !== id)
              : [
                  ...current,
                  { language, orthographyId: saved[rank(id)]?.orthographyId ?? null },
                ].sort((a, b) => rank(a.language.draftId) - rank(b.language.draftId));
            model.setLists((old) => ({ ...old, working }));
          }}
        />
        {language.label}
      </label>
    );
  });
}
