import { useMemo } from 'react';
import type { ParticipantRow, ProjectLanguage } from '../app/desktopProjectReadPageAccess';
import { t, tf, useLocale, type Locale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';
import { shownLanguageNames } from './shownLanguageNames';
import { DirectoryDisclosure } from './DirectoryDisclosure';
import { matchesParticipantGroup, participantGroups } from './participantGroups';
import { participantCount } from './ProjectParticipants';
import type { InfoModel, InfoTab } from './ProjectInfoWorkspace';

export type SummaryData = {
  profiles: Map<string, ProjectLanguage>;
  roster: Pick<ParticipantRow, 'roles' | 'restricted'>[] | null | undefined;
};

type Row = [string, string];

function peopleRows(locale: Locale, roster: SummaryData['roster']): Row[] {
  if (!roster?.length) return [];
  const rows: Row[] = [];
  for (const [key, label] of participantGroups(locale, roster)) {
    if (key === 'materials') continue;
    const count = roster.filter((person) => matchesParticipantGroup(person, key)).length;
    if (count) rows.push([label, participantCount(locale, count)]);
  }
  return rows;
}

export function ProjectModuleSummaries({
  items,
  model,
  profiles,
  roster,
  labels,
}: SummaryData & {
  items: { id: InfoTab; label: string; caption: string }[];
  model: InfoModel;
  labels: (role: 'objectLanguages' | 'workingLanguages') => string;
}) {
  const locale = useLocale();
  const shown = shownLanguageNames(
    { nodes: model.nodes, displays: model.snapshot?.languageDisplays ?? [] },
    model.nodes.map((node) => node.id),
    locale,
  );
  const names = new Map(
    model.nodes.map((node) => [node.id, shown.get(node.id) ?? dashboardTitle(node.name, locale)]),
  );
  const rows: Record<Exclude<InfoTab, 'basic'>, Row[]> = {
    languages: [
      [t(locale, 'app.workspace.objectLanguages'), labels('objectLanguages')],
      [t(locale, 'app.workspace.workingLanguages'), labels('workingLanguages')],
    ],
    orthographies: model.schemes.map((scheme) => [
      dashboardTitle(scheme.name, locale),
      [names.get(scheme.languageId), scheme.scriptTag].filter(Boolean).join(' · '),
    ]),
    distribution: [],
    usage: [],
    people: useMemo(() => peopleRows(locale, roster), [locale, roster]),
    custom: model.definitions.map((field) => [
      dashboardTitle(field.name, locale),
      t(
        locale,
        model.snapshot?.fieldValues[field.id] != null
          ? 'app.projectInfo.filled'
          : 'app.customFields.unset',
      ),
    ]),
  };
  for (const [id, name] of names) {
    const profile = profiles.get(id)?.profile;
    const places = profile?.places ?? [];
    const records = profile?.observations ?? [];
    if (places.length) {
      const mapped = places.filter((place) => place.latitude != null).length;
      rows.distribution.push([
        name,
        [
          tf(locale, 'app.info.places', { count: places.length }),
          t(locale, 'app.projectInfo.mapped') + ' ' + mapped,
        ].join(' · '),
      ]);
    }
    if (records.length) {
      const years = records.flatMap((row) => (row.year == null ? [] : [row.year]));
      const latest = years.length
        ? t(locale, 'app.projectInfo.recent') + ' ' + Math.max(...years)
        : '';
      rows.usage.push([
        name,
        [tf(locale, 'app.info.records', { count: records.length }), latest]
          .filter(Boolean)
          .join(' · '),
      ]);
    }
  }
  return (
    <div className="info-module-list">
      {items.map(({ id, label, caption }) => {
        if (id === 'basic') return null;
        const entries = rows[id];
        const missingProfile =
          (id === 'usage' || id === 'distribution') && profiles.size !== model.nodes.length;
        return (
          <DirectoryDisclosure title={label} caption={caption} keepCaption key={id}>
            {missingProfile ? (
              <span>—</span>
            ) : id === 'people' && !roster ? (
              <span>
                {t(
                  locale,
                  roster === undefined ? 'app.workspace.loading' : 'app.workspace.firstLoadFailed',
                )}
              </span>
            ) : entries.length ? (
              <dl>
                {entries.map(([title, value], index) => (
                  <div key={index}>
                    <dt>{title}</dt>
                    <dd>{value || '—'}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <span>
                {t(locale, id === 'people' ? 'app.projectInfo.empty' : 'app.directory.empty')}
              </span>
            )}
          </DirectoryDisclosure>
        );
      })}
    </div>
  );
}
