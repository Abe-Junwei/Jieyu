import { useQingEmpty } from '../components/QingEmpty';
import { ParticipantEmpty } from './ParticipantEmpty';
import { useRef, useState } from 'react';
import type { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import { useLocalStorage } from '../hooks/ui/useLocalStorage';
import { PanelButton } from '../components/ui/PanelButton';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { FormDisclosure } from '../components/ui/FormDisclosure';
import { t, tf, useLocale, type Locale } from '../i18n';
import { ProjectColumns } from './ProjectColumns';
import { InfoSummary } from './ProjectInfoDetails';
import { matchesParticipantGroup, participantGroups } from './participantGroups';
import { DirectoryReturn } from './LanguageDirectoryNavigation';

export function participantCount(locale: Locale, count: number) {
  return tf(locale, count === 1 ? 'app.projectInfo.countOne' : 'app.projectInfo.count', { count });
}

export async function projectPeople(
  client: ReturnType<typeof createDesktopClient>,
  sessionId: string,
) {
  // The directory owns role origins and redaction. The legacy summary also
  // needs gender and birth year, which are not part of the directory response.
  const [directory, speakers] = await Promise.all([
    client.participantDirectory(sessionId),
    client.listSpeakers(sessionId),
  ]);
  const profiles = new Map(speakers.map((person) => [person.id, person]));
  return directory.map(({ id, code, roles, pseudonym, restricted, name }) => {
    const profile = profiles.get(id);
    const hidden =
      restricted || !profile || (profile.accessRights != null && profile.accessRights !== 'open');
    const limited =
      hidden || (profile.consentStatus != null && profile.consentStatus !== 'granted');
    return {
      id,
      roles: hidden ? [] : roles,
      restricted: hidden,
      pseudonym,
      name: limited ? null : (pseudonym ?? name ?? code),
      gender: limited ? null : profile.gender,
      birthYear: limited ? null : profile.birthYear,
    };
  });
}
type People = Awaited<ReturnType<typeof projectPeople>>;
export function ProjectParticipants({
  people,
  retry,
}: {
  people: People | null | undefined;
  retry: () => void;
}) {
  const locale = useLocale();
  const qing = useQingEmpty();
  const [width, setWidth] = useLocalStorage<number | null>('jieyu.projectInfo.width.people', null);
  const [query, search] = useState('');
  const [activeGroup, setActiveGroup] = useState('all');
  const [selected, choose] = useState('');
  const [detail, show] = useState(false);
  const directory = useRef<HTMLElement>(null);
  const scroll = useRef(0);
  const label = (person: People[number]) =>
    person.pseudonym || person.name || t(locale, 'app.projectInfo.private');
  const rows = (people ?? []).filter((person) =>
    [label(person), person.name].some((s) => s?.toLowerCase().includes(query.trim().toLowerCase())),
  );
  const current = rows.find((p) => p.id === selected) ?? rows[0];
  const activeRole =
    current?.id === selected && matchesParticipantGroup(current, activeGroup) ? activeGroup : 'all';
  const roles = participantGroups(locale, rows);
  function summary(person: People[number]) {
    if (person.restricted) return t(locale, 'app.projectInfo.readOnly');
    const labels = person.roles.map((item) => roles.get('role/' + item.id));
    if (matchesParticipantGroup(person, 'materials')) labels.unshift(roles.get('materials'));
    if (labels.length === 0) labels.push(roles.get('unassigned'));
    return [...labels, t(locale, 'app.projectInfo.readOnly')].join(' · ');
  }

  const title = t(locale, 'app.projectInfo.participants');
  if (!people)
    return people === null ? (
      <div role="alert">
        {t(locale, 'app.workspace.firstLoadFailed')}
        <PanelButton variant="subtle" icon="RotateCcw" onClick={retry}>
          {t(locale, 'app.directory.retry')}
        </PanelButton>
      </div>
    ) : (
      <span role="status">{t(locale, 'app.workspace.loading')}</span>
    );
  const empty = qing && !current;
  const noMatch = qing ? people.length > 0 && !!query.trim() : !!query;
  const unmatched = qing
    ? 'app.participant.noMatch'
    : 'app.desktopTranscription.speakerDirectoryEmpty';
  return (
    <ProjectColumns
      catalog
      width={width ?? undefined}
      setWidth={setWidth}
      narrowDetail={!empty && detail}
    >
      <aside className="info-people" ref={directory}>
        <header>
          <h2>
            {title} <small>{participantCount(locale, rows.length)}</small>
          </h2>
          <input
            type="search"
            className="input"
            aria-label={t(locale, 'app.projectInfo.search')}
            placeholder={t(locale, 'app.projectInfo.search')}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </header>
        {[...roles.keys()].map((role) => {
          const group = rows.filter((person) => matchesParticipantGroup(person, role));
          if (!group.length) return null;
          return (
            <details key={role} open={!role.startsWith('role/')}>
              <summary>
                <JieyuIcon name="ChevronRight" />
                {roles.get(role)}
                <small>{group.length}</small>
              </summary>
              {group.map((person) => (
                <PanelButton
                  key={person.id}
                  className="directory-choice"
                  variant="ghost"
                  aria-current={current?.id === person.id && role === activeRole}
                  onClick={() => {
                    scroll.current =
                      directory.current?.closest('.project-info-scroll')?.scrollTop ?? 0;
                    setActiveGroup(role);
                    choose(person.id);
                    show(true);
                    requestAnimationFrame(() =>
                      directory.current?.parentElement
                        ?.querySelector<HTMLButtonElement>('.directory-return')
                        ?.focus(),
                    );
                  }}
                >
                  {label(person)}
                </PanelButton>
              ))}
            </details>
          );
        })}
        {!current && <p>{t(locale, noMatch ? unmatched : 'app.projectInfo.empty')}</p>}
        {empty && <ParticipantEmpty narrow readOnly search={noMatch} />}
      </aside>
      <div className="info-detail">
        <DirectoryReturn directoryRef={directory} scroll={scroll} back={() => show(false)} />
        {current ? (
          <div key={current.id}>
            <div className="info-title">
              <h2>{label(current)}</h2>
              <small>{summary(current)}</small>
              <InfoSummary
                rows={[
                  [t(locale, 'app.projectInfo.gender'), current.gender ?? ''],
                  [t(locale, 'app.projectInfo.birth'), String(current.birthYear ?? '')],
                ]}
              />
            </div>
            <FormDisclosure initial title={t(locale, 'app.metadata.basic')}>
              <InfoSummary
                rows={[
                  [t(locale, 'app.desktopTranscription.speakerName'), current.name ?? ''],
                  [t(locale, 'app.projectInfo.alias'), current.pseudonym ?? ''],
                ]}
              />
            </FormDisclosure>
          </div>
        ) : empty ? (
          <ParticipantEmpty readOnly search={noMatch} />
        ) : (
          <h2>{title}</h2>
        )}
      </div>
    </ProjectColumns>
  );
}
