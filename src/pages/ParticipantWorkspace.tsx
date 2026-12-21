import { ParticipantCreateButton, ParticipantEmpty } from './ParticipantEmpty';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  createDesktopClient,
  type ParticipantDetail,
  type ParticipantRow,
} from '../app/desktopProjectReadPageAccess';
import { subscribeDesktopDomainEvents } from '../desktop/desktopDomainEvents';
import { useLocalStorage } from '../hooks/ui/useLocalStorage';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, useLocale } from '../i18n';
import { DirectoryReturn } from './LanguageDirectoryNavigation';
import { DirectoryDisclosureState } from './DirectoryDisclosure';
import { participantCount } from './ProjectParticipants';
import { ProjectColumns } from './ProjectColumns';
import { ParticipantProfile } from './ParticipantProfile';
import { matchesParticipantGroup, participantGroups } from './participantGroups';
import type { ParticipantContext } from './useParticipantEditor';
import '../styles/pages/participant-workspace.css';

import type { Selection, participantMemory } from './participantMemory';
type Props = ParticipantContext & {
  editing: boolean;
  directory: ParticipantRow[] | null | undefined;
  retry: () => void;
  memory: ReturnType<typeof participantMemory>;
};
const fold = (s: string) => s.trim().normalize('NFKC').toLowerCase();
export function ParticipantWorkspace(props: Props) {
  const { host, sessionId, directory, retry, leave, memory } = props;
  const locale = useLocale();
  const [width, setWidth] = useLocalStorage<number | null>('jieyu.projectInfo.width.people', null);
  const [query, search] = useState(memory.query);
  const [selection, select] = useState<Selection>(memory.selection);
  const [creating, create] = useState<string | null>(null);
  const [narrow, show] = useState(memory.material?.personId === memory.selection.id);
  const [version, refresh] = useState(0);
  const [loaded, load] = useState<{ key: string; value: ParticipantDetail | null }>();
  const aside = useRef<HTMLElement>(null);
  const scroll = useRef(0);
  const retrying = useRef<string | null>(null);
  const content = useRef<HTMLDivElement>(null);
  const all = directory ?? [];
  const rows = all.filter((row) =>
    [row.code, row.name, row.pseudonym].some((v) => v && fold(v).includes(fold(query))),
  );
  const expanded = query ? memory.filteredGroups : memory.groups;
  function filter(value: string) {
    if (!query && value) {
      memory.beforeSearch = { selection, top: aside.current?.scrollTop ?? 0 };
      memory.filteredGroups.clear();
    } else if (!value && memory.beforeSearch) {
      const previous = memory.beforeSearch;
      memory.beforeSearch = null;
      select((memory.selection = previous.selection));
      requestAnimationFrame(() => {
        if (aside.current) aside.current.scrollTop = previous.top;
      });
    }
    search((memory.query = value));
  }
  const selected = all.find((row) => row.id === selection.id) ?? all[0];
  const current =
    props.editing && loaded?.value?.id
      ? all.find((row) => row.id === loaded.value?.id)
      : (rows.find((row) => row.id === selected?.id) ?? rows[0]);
  const id = creating !== null ? null : current?.id;
  const key = JSON.stringify([sessionId, id, creating, version]);
  const detail = loaded?.key === key ? loaded.value : undefined;
  function reload() {
    refresh((v) => v + 1);
    retry();
  }
  useEffect(() => {
    if (id === undefined) return;
    let live = true;
    const receive = (value: ParticipantDetail | null) => {
      if (live) load({ key, value });
    };
    void createDesktopClient({ desktopCall: host.desktopCall })
      .participantDetail(sessionId, id)
      .then(receive, () => receive(null));
    return () => {
      live = false;
    };
  }, [host.desktopCall, sessionId, id, key]);
  useEffect(() =>
    subscribeDesktopDomainEvents((event) => {
      if (
        event.sessionId === sessionId &&
        event.type === 'history.moved' &&
        !content.current?.querySelector('.form-action-bar')
      )
        reload();
    }),
  );
  useLayoutEffect(() => {
    if (
      detail &&
      narrow &&
      content.current?.querySelector('.directory-return')?.getClientRects().length
    )
      content.current
        .querySelector<HTMLButtonElement>('.directory-return')
        ?.focus({ preventScroll: true });
    if (detail && content.current)
      content.current.scrollTop = memory.offset.get(detail.id ?? '') ?? 0;
    if (retrying.current && detail !== undefined) {
      if (retrying.current === id && document.activeElement === document.body)
        content.current
          ?.querySelector<HTMLElement>(detail ? '.info-title h2' : '[role=alert] button')
          ?.focus();
      retrying.current = null;
    }
  }, [detail, memory, narrow, id]);
  const groups = participantGroups(locale, rows);
  const active =
    current && matchesParticipantGroup(current, selection.group) ? selection.group : 'all';
  function choose(group: string, person?: ParticipantRow) {
    leave.guard(() => {
      scroll.current = aside.current?.closest('.project-info-scroll')?.scrollTop ?? 0;
      if (person) {
        select((memory.selection = { group, id: person.id }));
        create(null);
      } else {
        create(group.startsWith('role/') ? group.slice(5) : '');
        refresh((v) => v + 1);
      }
      show(true);
      requestAnimationFrame(() =>
        content.current?.querySelector<HTMLButtonElement>('.directory-return')?.focus(),
      );
    });
  }
  function reset() {
    create(null);
    if (creating !== null) show(false);
    reload();
  }
  function finish(next: string | null) {
    create(null);
    memory.beforeSearch = null;
    if (next && next === id) {
      select((memory.selection = { ...selection, id: next }));
      search((memory.query = ''));
    }
    if (next !== id) {
      search((memory.query = ''));
      memory.groups.set('all', true);
      select((memory.selection = { group: 'all', id: next ?? '' }));
      if (!next) show(false);
    }
    reload();
  }
  const onCreate = () => choose('all');
  const failed = (again: () => void) => (
    <div role="alert" className="participant-line">
      {t(locale, 'app.workspace.firstLoadFailed')}
      <PanelButton variant="subtle" icon="RotateCcw" onClick={again}>
        {t(locale, 'app.directory.retry')}
      </PanelButton>
      {directory && id != null && <ParticipantCreateButton onCreate={onCreate} />}
    </div>
  );
  const loading = <span role="status">{t(locale, 'app.workspace.loading')}</span>;
  if (!directory) return directory === null ? failed(reload) : loading;
  const empty = id === undefined && !props.editing;
  const noMatch = all.length > 0 && !!query.trim();
  const back = (
    <DirectoryReturn
      directoryRef={aside}
      scroll={scroll}
      back={() => leave.guard(() => show(false))}
    />
  );
  const title = t(locale, 'app.projectInfo.participants');
  const object = id ?? '';
  if (!memory.sections.has(object)) memory.sections.set(object, new Map());
  return (
    <ProjectColumns
      catalog
      width={width ?? undefined}
      setWidth={setWidth}
      narrowDetail={!empty && (narrow || props.editing || creating !== null)}
    >
      <aside ref={aside} className="info-people participant-directory">
        <header>
          <div className="participant-line">
            <h2>
              {title}{' '}
              <small>
                {query ? rows.length + ' / ' : ''}
                {participantCount(locale, all.length)}
              </small>
            </h2>
            {!empty && <ParticipantCreateButton onCreate={onCreate} />}
          </div>
          <input
            className="input"
            type="search"
            placeholder={t(locale, 'app.participant.search')}
            aria-label={t(locale, 'app.participant.search')}
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
        </header>
        <div className="directory-options">
          {[...groups].map(([group, label]) => {
            const members = rows.filter((row) => matchesParticipantGroup(row, group));
            if (!members.length) return null;
            return (
              <details
                key={(query ? 'filter/' : 'default/') + group}
                open={expanded.get(group) ?? !group.startsWith('role/')}
                onToggle={(e) => expanded.set(group, e.currentTarget.open)}
              >
                <summary>
                  <JieyuIcon name="ChevronRight" />
                  {label}
                  {group.startsWith('role/') && (
                    <PanelButton
                      size="compact"
                      variant="ghost"
                      aria-label={tf(locale, 'app.participant.groupAdd', { role: label })}
                      onClick={(e) => {
                        e.preventDefault();
                        choose(group);
                      }}
                    >
                      <JieyuIcon name="Plus" />
                    </PanelButton>
                  )}
                  <small>{members.length}</small>
                </summary>
                {members.map((person) => (
                  <PanelButton
                    key={person.id}
                    variant="ghost"
                    className="directory-choice"
                    aria-current={active === group && person.id === id}
                    onClick={() => choose(group, person)}
                  >
                    {person.pseudonym || person.name || person.code}
                    <small>
                      {person.roles.some(
                        (role) => 'role/' + role.id === group && role.materialOnly,
                      ) && t(locale, 'app.participant.materialOnly') + ' '}
                      {(person.pseudonym || person.name) && person.code}
                    </small>
                  </PanelButton>
                ))}
              </details>
            );
          })}
          {!rows.length && (
            <p>{t(locale, noMatch ? 'app.participant.noMatch' : 'app.projectInfo.empty')}</p>
          )}
          {empty && <ParticipantEmpty narrow search={noMatch} onCreate={onCreate} />}
        </div>
      </aside>
      <div
        ref={content}
        className="directory-content participant-content"
        data-unconfirmed="false"
        onScroll={(e) => {
          if (detail) memory.offset.set(object, e.currentTarget.scrollTop);
        }}
      >
        {!detail && back}
        {empty ? (
          <ParticipantEmpty search={noMatch} onCreate={onCreate} />
        ) : id === undefined ? (
          <p>{t(locale, query ? 'app.participant.noMatch' : 'app.participant.empty')}</p>
        ) : detail === undefined ? (
          loading
        ) : !detail ? (
          failed(() => {
            retrying.current = id;
            refresh((value) => value + 1);
          })
        ) : (
          <DirectoryDisclosureState.Provider value={memory.sections.get(object)!}>
            <ParticipantProfile
              key={key}
              {...props}
              onCreate={onCreate}
              back={back}
              detail={detail}
              initialRole={creating ?? ''}
              finish={finish}
              reset={reset}
            />
          </DirectoryDisclosureState.Provider>
        )}
      </div>
    </ProjectColumns>
  );
}
