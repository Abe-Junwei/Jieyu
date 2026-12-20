import { participantRoles, type ParticipantRow } from '../app/desktopProjectReadPageAccess';
import { t, type Locale } from '../i18n';
import { roleTitle } from './ParticipantRoles';

type GroupedPerson = Pick<ParticipantRow, 'roles' | 'restricted'>;

export function participantGroups(locale: Locale, rows: GroupedPerson[]) {
  const groups = new Map([['all', t(locale, 'app.projectInfo.all')]]);
  const list = new Map(
    rows
      .flatMap((person) => (person.restricted ? [] : person.roles))
      .map((role) => [role.id, role]),
  );
  for (const key of [
    ...participantRoles,
    ...[...list.values()].sort((a, b) => (a.ordinal ?? 0) - (b.ordinal ?? 0)).map((r) => r.id),
  ]) {
    const role = list.get(key);
    if (role) groups.set('role/' + role.id, roleTitle(locale, role));
  }
  groups.set('materials', t(locale, 'app.participant.only'));
  groups.set('unassigned', t(locale, 'app.projectInfo.unassigned'));
  return groups;
}

export function matchesParticipantGroup(row: GroupedPerson, group: string) {
  if (group === 'all') return true;
  if (row.restricted) return false;
  if (group === 'unassigned') return !row.roles.length;
  if (group === 'materials')
    return row.roles.length > 0 && row.roles.every((role) => role.materialOnly);
  return row.roles.some((role) => 'role/' + role.id === group);
}
