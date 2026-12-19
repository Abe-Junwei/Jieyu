import { useRef, useState } from 'react';
import type { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import { useLocalStorage } from '../hooks/ui/useLocalStorage';
import { PanelButton } from '../components/ui/PanelButton';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { FormDisclosure } from '../components/ui/FormDisclosure';
import { t, tf, useLocale, type Locale } from '../i18n';
import { ProjectColumns } from './ProjectColumns';
import { InfoSummary } from './ProjectInfoDetails';
import { DirectoryReturn } from './LanguageDirectoryNavigation';

export function participantCount(locale: Locale, count: number) {
  return tf(locale, count === 1 ? 'app.projectInfo.countOne' : 'app.projectInfo.count', { count });
}

export async function projectPeople(
  client: ReturnType<typeof createDesktopClient>,
  sessionId: string,
) {
  const rows = await client.listSpeakers(sessionId);
  return rows.map(
    ({ id, directoryRoles, pseudonym, consentStatus, accessRights, name, gender, birthYear }) => {
      const limited =
        (accessRights != null && accessRights !== 'open') ||
        (consentStatus != null && consentStatus !== 'granted');
      return {
        id,
        roles: directoryRoles ?? [],
        pseudonym,
        name: limited ? null : name,
        gender: limited ? null : gender,
        birthYear: limited ? null : birthYear,
      };
    },
  );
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
  const activeRole = current?.id === selected ? activeGroup : 'all';
  const roles = new Map<string, string>([['all', t(locale, 'app.projectInfo.all')]]);
  for (const person of rows)
    for (const item of person.roles) {
      const key = item.id;
      const builtin =
        key === 'speaker' || key === 'translator' || key === 'annotator' || key === 'researcher';
      roles.set(
        'term/' + key,
        item.builtin && builtin ? t(locale, `app.projectInfo.${key}`) : item.label,
      );
    }
  const unassigned = t(locale, 'app.projectInfo.unassigned');
  roles.set('unassigned', unassigned);

  const title = t(locale, 'app.projectInfo.participants');
  if (!people)
    return people === null ? (
      <div role="alert">
        {t(locale, 'app.workspace.firstLoadFailed')}
        <PanelButton onClick={retry}>{t(locale, 'app.directory.retry')}</PanelButton>
      </div>
    ) : (
      <span role="status">{t(locale, 'app.workspace.loading')}</span>
    );
  return (
    <ProjectColumns catalog width={width ?? undefined} setWidth={setWidth} narrowDetail={detail}>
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
          const group = rows.filter(
            (p) =>
              role === 'all' ||
              (role === 'unassigned'
                ? p.roles.length === 0
                : p.roles.some((item) => 'term/' + item.id === role)),
          );
          if (!group.length) return null;
          return (
            <details key={role} open={role === 'all'}>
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
        {!current && (
          <p>
            {t(
              locale,
              query ? 'app.desktopTranscription.speakerDirectoryEmpty' : 'app.projectInfo.empty',
            )}
          </p>
        )}
      </aside>
      <div className="info-detail">
        <DirectoryReturn directoryRef={directory} scroll={scroll} back={() => show(false)} />
        {current ? (
          <div key={current.id}>
            <div className="info-title">
              <h2>{label(current)}</h2>
              <small>
                {current.roles.map((item) => roles.get('term/' + item.id)).join(' · ') ||
                  unassigned}{' '}
                · {t(locale, 'app.projectInfo.readOnly')}
              </small>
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
        ) : (
          <h2>{title}</h2>
        )}
      </div>
    </ProjectColumns>
  );
}
