import type { useProjectRecordLeave } from './useProjectRecordLeave';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { createDesktopClient, type ProjectLanguage } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { DesktopTabs } from '../components/ui/DesktopTabs';
import { FormActionBar } from '../components/ui/FormLayout';
import { DesktopPageHeader } from '../components/ui/DesktopPageHeader';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, tf, useLocale } from '../i18n';
import { DirectoryDisclosureState } from './DirectoryDisclosure';
import { DesktopLanguageDirectory, type DirectoryContext } from './DesktopLanguageDirectory';
import { revealGrowingField, updateSummary } from './projectInfoScroll';
import { ProjectInfoDetails } from './ProjectInfoDetails';
import { participantCount, ProjectParticipants, projectPeople } from './ProjectParticipants';
import '../styles/pages/project-info-workspace.css';

const keys = {
  basic: 'app.metadata.basic',
  languages: 'app.metadata.projectLanguages',
  orthographies: 'app.directory.orthographies',
  distribution: 'app.directory.distribution',
  usage: 'app.directory.usage',
  people: 'app.projectInfo.participants',
  custom: 'app.metadata.custom',
} as const;
export type InfoTab = keyof typeof keys;
export type InfoModel = DirectoryContext['model'];
type Props = {
  host: DesktopReadHost;
  sessionId: string;
  model: InfoModel;
  leave: ReturnType<typeof useProjectRecordLeave>;
  root: RefObject<HTMLDivElement | null>;
  tab: InfoTab;
  navigate: (tab: InfoTab | 'close') => void;
  feedback: ReactNode;
  custom: ReactNode;
  save: () => void;
  cancel: () => void;
  onLocation: () => void;
};
function useSummaryData(
  host: DesktopReadHost,
  sessionId: string,
  nodes: ProjectLanguage[],
  loaded: boolean,
) {
  const [people, setPeople] = useState<Awaited<ReturnType<typeof projectPeople>> | null>();
  const [profiles, setProfiles] = useState(new Map<string, ProjectLanguage>());
  const [retry, refresh] = useState(0);
  useEffect(() => {
    if (!loaded) return;
    let current = true;
    const client = createDesktopClient({ desktopCall: host.desktopCall });
    void projectPeople(client, sessionId).then(
      (rows) => {
        if (current) setPeople(rows);
      },
      () => {
        if (current) setPeople(null);
      },
    );
    void Promise.all(
      nodes.map(async (node) => client.getLanguage(sessionId, node.id).catch(() => null)),
    ).then((rows) => {
      if (current)
        setProfiles(new Map(rows.flatMap((row) => (row ? [[row.id, row] as const] : []))));
    });
    return () => {
      current = false;
    };
  }, [host.desktopCall, sessionId, nodes, loaded, retry]);
  return { people, profiles, retry: () => refresh((v) => v + 1) };
}
export function ProjectInfoWorkspace({
  host,
  sessionId,
  model,
  leave,
  root,
  tab,
  navigate,
  feedback,
  custom,
  save,
  cancel,
  onLocation,
}: Props) {
  const locale = useLocale();
  const title = t(locale, 'app.workspace.info');
  const [selectedNode, selectNode] = useState('');
  const [schemes, setSchemes] = useState(new Map<string, string>());
  const [openDetail, setDetail] = useState(false);
  const [compact, setCompact] = useState(false);
  const header = useRef<HTMLDivElement>(null);
  const memory = useRef(new Map<string, Map<string, boolean>>());
  const scroll = useRef(new Map<string, number>());
  const { people, profiles, retry } = useSummaryData(
    host,
    sessionId,
    model.nodes,
    !!model.snapshot,
  );
  const { snapshot, recordOpen, busy, unknown } = model;
  const disabled = busy || unknown;
  const collapsed = useRef(new Map<string, Set<string>>());
  const counts = [...profiles.values()];
  const known = counts.length === model.nodes.length;
  const total = (kind: 'places' | 'observations') =>
    counts.reduce((n, l) => n + (l.profile?.[kind]?.length ?? 0), 0);
  const summaries = {
    basic: '',
    languages: tf(locale, 'app.info.roleCounts', {
      object: snapshot?.objectLanguages.length ?? 0,
      working: snapshot?.workingLanguages.length ?? 0,
    }),
    orthographies: tf(locale, 'app.info.schemes', { count: model.schemes.length }),
    distribution: known ? tf(locale, 'app.info.places', { count: total('places') }) : '—',
    usage: known ? tf(locale, 'app.info.records', { count: total('observations') }) : '—',
    people: people ? participantCount(locale, people.length) : '—',
    custom: tf(locale, 'app.projectInfo.complete', {
      done: model.definitions.filter((d) => snapshot?.fieldValues[d.id] != null).length,
      total: model.definitions.length,
    }),
  };
  const items = (Object.keys(keys) as InfoTab[])
    .filter((id) => id !== 'custom' || model.definitions.length)
    .map((id) => ({
      id,
      label: t(locale, keys[id]),
      disabled: disabled && id !== tab,
      caption: summaries[id],
    }));
  const active = items.find((i) => i.id === tab)?.id ?? 'basic';
  const go = (next: InfoTab | 'close') => {
    if (next === active) return;
    leave.guard(() => {
      setDetail(false);
      navigate(next);
    });
  };
  useLayoutEffect(() => {
    const el = header.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () =>
      setCompact(
        el.clientWidth <
          ((locale === 'en-US' ? 1160 : 840) * parseFloat(getComputedStyle(el).fontSize)) / 14,
      );
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, [locale]);
  const project = active === 'basic' || active === 'custom';
  const objectKey = project || active === 'people' ? active : active + '/' + selectedNode;
  if (!memory.current.has(objectKey)) memory.current.set(objectKey, new Map());
  useLayoutEffect(() => {
    const el = root.current?.querySelector<HTMLElement>('[role=tabpanel]');
    if (!el) return;
    const restore = () => {
      for (const node of el.querySelectorAll<HTMLElement>(
        '.info-detail,.directory-content,aside',
      )) {
        node.scrollTop =
          scroll.current.get(node.tagName === 'ASIDE' ? active : objectKey + '/body') ?? 0;
      }
    };
    restore();
    const frame = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(frame);
  }, [active, objectKey, root, snapshot]);
  const footer = !recordOpen && (
    <FormActionBar
      dirty={model.dirty || unknown}
      cancel={cancel}
      cancelDisabled={busy || unknown}
      disabled={busy || !!model.conflict}
      onSave={save}
      title={t(locale, unknown ? 'app.metadata.check' : 'app.metadata.saveChanges')}
    />
  );
  return (
    <div ref={root} className="project-info-page info-workspace" role="region" aria-label={title}>
      {leave.dialog}
      <div ref={header} className="info-heading" data-compact={compact}>
        <DesktopPageHeader
          title={title}
          action={
            <>
              <DesktopTabs
                appearance="underline"
                prefix="project-info"
                label={title}
                value={active}
                items={items}
                onChange={go}
              />
              {compact && (
                <select
                  className="input select-caret"
                  aria-label={t(locale, 'app.directory.moreTabs')}
                  value={active}
                  disabled={disabled}
                  onChange={(e) => go(e.target.value as InfoTab)}
                >
                  {items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                className="icon-btn"
                aria-label={t(locale, 'app.dashboard.close')}
                disabled={disabled}
                onClick={() => go('close')}
              >
                <JieyuIcon name="X" />
              </button>
            </>
          }
        />
      </div>
      <div className="project-info-scroll">
        <div
          className="desktop-creation-dialog panel-design-match project-info-fields"
          data-directory="true"
        >
          {feedback}
          <DirectoryDisclosureState.Provider value={memory.current.get(objectKey)!}>
            <div
              role="tabpanel"
              onFocusCapture={(e) => leave.rememberField(e.target)}
              onInputCapture={(e) => revealGrowingField(e.target)}
              id={'project-info-' + active}
              aria-labelledby={'project-info-' + active + '-tab'}
              onScrollCapture={(e) => {
                const node = e.target as HTMLElement;
                if (!node.matches('.directory-content,.info-detail,aside')) return;
                scroll.current.set(
                  node.tagName === 'ASIDE' ? active : objectKey + '/body',
                  node.scrollTop,
                );
                if (node.tagName !== 'ASIDE') updateSummary(node);
              }}
            >
              {snapshot &&
                (active === 'basic' || active === 'custom' ? (
                  <ProjectInfoDetails
                    {...{ host, sessionId, model, items, go, custom, footer, onLocation }}
                    tab={active}
                  />
                ) : active === 'people' ? (
                  <ProjectParticipants {...{ people, retry }} />
                ) : (
                  <DesktopLanguageDirectory
                    key={active}
                    {...{ host, sessionId, model, selectedNode, selectNode, openDetail }}
                    layout={{
                      profiles,
                      schemes,
                      setSchemes,
                      footer,
                      leave,
                      collapsed: collapsed.current,
                    }}
                    tab={active}
                    manageSchemes={() => {
                      setDetail(true);
                      navigate('orthographies');
                    }}
                  />
                ))}
            </div>
          </DirectoryDisclosureState.Provider>
        </div>
      </div>
    </div>
  );
}
