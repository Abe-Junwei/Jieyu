import { useContext } from 'react';
import { ProjectHistoryContext } from './ProjectHistorySession';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { JIEYU_ICON_PANEL } from '../utils/jieyuIcon';
import { PanelButton } from '../components/ui/PanelButton';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { DirectoryDisclosureState } from './DirectoryDisclosure';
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
  footer,
  editing,
  feedback,
  loaded,
  hasCustom,
  directory,
  sections,
}: {
  root: RefObject<HTMLDivElement | null>;
  tab: ProjectInfoTab;
  setTab: (tab: ProjectInfoTab) => void;
  actions: ReactNode;
  footer?: ReactNode;
  editing: boolean;
  feedback: ReactNode;
  loaded: boolean;
  hasCustom: boolean;
  directory: boolean;
  sections: Record<ProjectInfoTab, ReactNode>;
}) {
  const locale = useLocale();
  const disclosureState = useRef(new Map<string, boolean>());
  const tabsRoot = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(false);
  useEffect(() => {
    const tabs = tabsRoot.current?.querySelector('[role="tablist"]');
    const nav = tabsRoot.current;
    if (!nav || !tabs || typeof ResizeObserver === 'undefined') return;
    const measure = () => setOverflow(tabs.scrollWidth > nav.clientWidth + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    for (const child of tabs.children) observer.observe(child);
    measure();
    return () => observer.disconnect();
  }, [hasCustom, directory, locale]);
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
  const history = useContext(ProjectHistoryContext);
  const selected = tab === 'custom' && !hasCustom ? 'basic' : tab;
  return (
    <div
      role="region"
      aria-label={title}
      className="project-info-page"
      ref={root}
      inert={history?.busy}
    >
      <DesktopPageHeader
        title={title}
        action={<div className="project-info-actions">{actions}</div>}
      />
      <div className="project-info-navigation" ref={tabsRoot}>
        <DesktopTabs
          appearance="underline"
          prefix="project-info"
          label={title}
          value={selected}
          items={
            editing ? items.map((item) => ({ ...item, disabled: item.id !== selected })) : items
          }
          onChange={setTab}
        />
        {overflow && !editing && (
          <select
            className="project-info-tab-picker input select-caret"
            aria-label={t(locale, 'app.directory.moreTabs')}
            value={selected}
            onChange={(event) => {
              const next = items.find((item) => item.id === event.target.value);
              if (!next) return;
              setTab(next.id);
              document
                .getElementById(`project-info-${next.id}-tab`)
                ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            }}
          >
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        )}
      </div>
      <DirectoryDisclosureState.Provider value={disclosureState.current}>
        <div className="project-info-scroll">
          <div
            className="desktop-creation-dialog panel-design-match project-info-fields"
            data-directory={directory && selected !== 'custom'}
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
      </DirectoryDisclosureState.Provider>
      {footer}
    </div>
  );
}

export function ProjectInfoTitleActions({
  name,
  close,
}: {
  name: string;
  close: (() => void) | null;
}) {
  const label = t(useLocale(), 'app.dashboard.close');
  return (
    <>
      <span>{name}</span>
      {close && (
        <PanelButton variant="ghost" aria-label={label} title={label} onClick={close}>
          <JieyuIcon name="X" className={JIEYU_ICON_PANEL} />
        </PanelButton>
      )}
    </>
  );
}
