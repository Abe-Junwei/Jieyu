import { useLayoutEffect, type ReactNode, type RefObject } from 'react';
import { DesktopTabs } from '../components/ui/DesktopTabs';
import { DesktopPageHeader } from '../components/ui/DesktopPageHeader';
import { t, useLocale } from '../i18n';
import '../styles/pages/desktop-project-info.css';

const tabs = ['basic', 'languages', 'orthographies', 'distribution', 'usage', 'custom'] as const;
export type ProjectInfoTab = (typeof tabs)[number];

export function DesktopProjectInfoPage({
  root,
  tab,
  setTab,
  actions,
  feedback,
  loaded,
  validationAttempt,
  hasCustom,
  directory,
  sections,
}: {
  root: RefObject<HTMLDivElement | null>;
  tab: ProjectInfoTab;
  setTab: (tab: ProjectInfoTab) => void;
  actions: ReactNode;
  feedback: ReactNode;
  loaded: boolean;
  validationAttempt: number;
  hasCustom: boolean;
  directory: boolean;
  sections: Record<ProjectInfoTab, ReactNode>;
}) {
  const locale = useLocale();
  const title = t(locale, 'app.workspace.info');
  const items = tabs
    .filter(
      (id) =>
        (id !== 'custom' || hasCustom) &&
        (directory || id === 'basic' || id === 'custom' || id === 'languages'),
    )
    .map((id) => ({
      id,
      label: t(
        locale,
        id === 'languages'
          ? 'app.metadata.projectLanguages'
          : id === 'custom' || id === 'basic'
            ? `app.metadata.${id}`
            : `app.directory.${id}`,
      ),
    }));
  const selected = tab === 'custom' && !hasCustom ? 'basic' : tab;
  useLayoutEffect(() => {
    if (!validationAttempt) return;
    const first = root.current?.querySelector('[aria-invalid="true"]:not([readonly])');
    const invalid = first?.closest<HTMLElement>('[role="tabpanel"]')?.dataset.section;
    const target = tabs.find((id) => id === invalid);
    if (target) setTab(target);
  }, [validationAttempt, root, setTab]);
  return (
    <div role="region" aria-label={title} className="project-info-page" ref={root}>
      <DesktopPageHeader
        title={title}
        action={<div className="project-info-actions">{actions}</div>}
      />
      <DesktopTabs
        appearance="underline"
        prefix="project-info"
        label={title}
        value={selected}
        items={items}
        onChange={setTab}
      />
      <div className="project-info-scroll">
        <div
          className="desktop-creation-dialog panel-design-match project-info-fields"
          data-directory={directory && selected !== 'basic' && selected !== 'custom'}
        >
          {feedback}
          {items.map(({ id }) => (
            <div
              key={id}
              role="tabpanel"
              id={`project-info-${id}`}
              data-section={id}
              aria-labelledby={`project-info-${id}-tab`}
              hidden={selected !== id}
            >
              {loaded && sections[id]}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
