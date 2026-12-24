import { replacementTerms } from '../app/desktopProjectReadPageAccess';
import type {
  MaterialEdit,
  MaterialOptions,
  MaterialPerson,
  MaterialRelations,
  MaterialTerm,
  ParticipantRow,
} from '../app/desktopProjectReadPageAccess';
import { t, tf, type Locale } from '../i18n';
import { roleTitle } from './ParticipantRoles';

export function displayPerson(person: ParticipantRow) {
  return [person.pseudonym || (person.restricted ? null : person.name), person.code]
    .filter(Boolean)
    .join(' · ');
}
export function termLabel(locale: Locale, term: MaterialTerm) {
  return term.kind === 'role'
    ? roleTitle(locale, { ...term, builtin: term.builtin ? 1 : 0 })
    : term.label;
}
export const emptyEdit = (initial: MaterialRelations): MaterialEdit => ({
  ...initial,
  newTerms: [],
  newPeople: [],
  termRevisions: {},
});
export function changes(draft: MaterialEdit, candidates: MaterialPerson[]) {
  const result: MaterialPerson[] = [];
  for (const candidate of candidates) {
    const current = draft.people.find((p) => p.personId === candidate.personId);
    const roles = candidate.roles.filter((id) => !current?.roles.includes(id));
    if (!current || roles.length) result.push({ ...candidate, roles });
  }
  return result;
}
export function mergePeople(people: MaterialPerson[], add: MaterialPerson[]) {
  const merged = new Map(people.map((p) => [p.personId, p]));
  for (const row of add) {
    const old = merged.get(row.personId);
    merged.set(row.personId, {
      personId: row.personId,
      roles: [...new Set([...(old?.roles ?? []), ...row.roles])],
    });
  }
  return [...merged.values()];
}

function key({ people, genres, keywords }: MaterialRelations) {
  return JSON.stringify([
    people
      .map((p) => [p.personId, [...p.roles].sort()])
      .sort(([a], [b]) => String(a).localeCompare(String(b))),
    [...genres].sort(),
    [...keywords].sort(),
  ]);
}
export function usedTerms(draft: MaterialRelations) {
  return new Set([...draft.genres, ...draft.keywords, ...draft.people.flatMap((row) => row.roles)]);
}
export function materialPatch(
  initial: MaterialRelations,
  draft: MaterialEdit,
  terms: MaterialTerm[],
): MaterialEdit | undefined {
  if (key(initial) === key(draft)) return undefined;
  const ids = usedTerms(draft);
  const expected = replacementTerms(initial, draft);
  return {
    ...draft,
    newPeople: draft.newPeople.filter((p) => draft.people.some((r) => r.personId === p.draftId)),
    newTerms: draft.newTerms.filter((term) => ids.has(term.draftId)),
    termRevisions: Object.fromEntries(
      terms
        .filter((term) => expected.has(term.id))
        .map((term) => [term.id, draft.termRevisions[term.id] ?? term.revision]),
    ),
  };
}
export function personLabels(locale: Locale, draft: MaterialEdit, people: ParticipantRow[]) {
  const names = new Map(people.map((person) => [person.id, displayPerson(person)]));
  draft.newPeople.forEach((p, i) =>
    names.set(
      p.draftId,
      [p.pseudonym || p.name, tf(locale, 'app.material.draft', { index: i + 1 })]
        .filter(Boolean)
        .join(' · '),
    ),
  );
  return (id: string) => names.get(id) ?? t(locale, 'app.material.unavailable');
}
export function previewBasis(options: MaterialOptions, origin: 'timeline' | 'source') {
  return JSON.stringify([options.revision, options.generation, options[origin]]);
}

export function materialFailure(
  locale: Locale,
  error: unknown,
  fallback: 'app.metadata.failed' | 'app.assets.saveFailed',
) {
  if (String(error).includes('naming filename invalid'))
    return { nameError: t(locale, 'app.naming.invalid') };
  if (String(error).includes('naming filename conflict'))
    return { nameError: t(locale, 'app.naming.conflict') };
  const stale = error instanceof Error && error.message.includes('material definition changed');
  return t(locale, stale ? 'app.material.definitionStale' : fallback);
}
