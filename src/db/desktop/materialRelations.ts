import { participantRoles } from './participantTypes';
import type Database from 'better-sqlite3';
import type {
  MaterialEdit,
  MaterialPerson,
  MaterialRelations,
  MaterialTarget,
} from './materialTypes';
import { createPerson, replayPeople } from './materialRelationsPeople';
import { termResolver, termBasis, replayTerms } from './materialRelationsTerms';
import { same } from './participantWriteRelations';
import { readHistory, historyHoldsIds } from './sessionHistory';

type Db = InstanceType<typeof Database>;
function stale(): never {
  throw Error('material relations conflict');
}
function table({ kind, id }: MaterialTarget) {
  if ((kind !== 'manuscript' && kind !== 'asset') || typeof id !== 'string' || id.trim() === '')
    stale();
  return kind;
}
function sorted(ids: string[]) {
  if (
    ids.some((id) => typeof id !== 'string' || id.trim() === '') ||
    new Set(ids).size !== ids.length
  )
    stale();
  return ids.sort();
}
export function readRelations(db: Db, target: MaterialTarget): MaterialRelations {
  const k = table(target);
  const people = new Map<string, MaterialPerson>();
  for (const { personId, role } of db
    .prepare(
      `SELECT p.person_id AS personId,r.role FROM ${k}_people p LEFT JOIN ${k}_roles r USING(owner_id,person_id) WHERE p.owner_id=? ORDER BY p.person_id,r.role`,
    )
    .all(target.id) as { personId: string; role: string | null }[]) {
    const entry = people.get(personId) ?? { personId, roles: [] };
    if (role !== null) entry.roles.push(role);
    people.set(personId, entry);
  }
  const terms = db
    .prepare(`SELECT term_id AS id,kind FROM ${k}_terms WHERE owner_id=? ORDER BY term_id`)
    .all(target.id) as { id: string; kind: string }[];
  const ids = (kind: string) => terms.filter((t) => t.kind === kind).map((t) => t.id);
  return { people: [...people.values()], genres: ids('genre'), keywords: ids('keyword') };
}

function apply(
  db: Db,
  target: MaterialTarget,
  before: MaterialRelations,
  after: MaterialRelations,
) {
  const k = table(target);
  const id = target.id;
  for (const person of before.people) {
    const next = after.people.find((p) => p.personId === person.personId);
    for (const role of person.roles)
      if (next?.roles.includes(role) !== true)
        db.prepare(`DELETE FROM ${k}_roles WHERE owner_id=? AND person_id=? AND role=?`).run(
          id,
          person.personId,
          role,
        );
    if (!next)
      db.prepare(`DELETE FROM ${k}_people WHERE owner_id=? AND person_id=?`).run(
        id,
        person.personId,
      );
  }
  for (const person of after.people) {
    const prior = before.people.find((p) => p.personId === person.personId);
    if (!prior)
      db.prepare(`INSERT INTO ${k}_people(owner_id,person_id) VALUES(?,?)`).run(
        id,
        person.personId,
      );
    for (const role of person.roles)
      if (prior?.roles.includes(role) !== true)
        db.prepare(`INSERT INTO ${k}_roles(owner_id,person_id,role) VALUES(?,?,?)`).run(
          id,
          person.personId,
          role,
        );
  }
  for (const kind of ['genre', 'keyword'] as const) {
    const key = kind === 'genre' ? 'genres' : 'keywords';
    for (const term of before[key])
      if (!after[key].includes(term))
        db.prepare(`DELETE FROM ${k}_terms WHERE owner_id=? AND term_id=? AND kind=?`).run(
          id,
          term,
          kind,
        );
    for (const term of after[key])
      if (!before[key].includes(term))
        db.prepare(`INSERT INTO ${k}_terms(owner_id,term_id,kind) VALUES(?,?,?)`).run(
          id,
          term,
          kind,
        );
  }
  if (!same(readRelations(db, target), after)) stale();
}

export type MaterialChange = {
  target: MaterialTarget;
  before: MaterialRelations;
  after: MaterialRelations;
  newPeople: ReturnType<typeof createPerson>[];
  newTerms: ReturnType<typeof replayTerms>;
  termIds: Record<string, string>;
  basis: ReturnType<typeof termBasis>;
};

export function writeRelations(db: Db, target: MaterialTarget, edit: MaterialEdit): MaterialChange {
  if (!db.inTransaction) stale();
  const before = readRelations(db, target);
  const drafts = sorted([...edit.newPeople, ...edit.newTerms].map((t) => t.draftId));
  for (const id of drafts)
    if (
      participantRoles.some((role) => role === id) ||
      db
        .prepare(
          'SELECT 1 FROM speakers WHERE id=? UNION ALL SELECT 1 FROM participant_terms WHERE id=?',
        )
        .get(id, id) !== undefined
    )
      stale();
  const people = sorted(edit.people.map((p) => p.personId));
  const newPeople = edit.newPeople.map((entry) => {
    if (!people.includes(entry.draftId)) stale();
    return createPerson(db, entry);
  });
  const { resolve, newTerms, complete } = termResolver(db, edit, before);
  const members = edit.people.map((p) => ({
    personId: newPeople.find((person) => person.draftId === p.personId)?.id ?? p.personId,
    roles: sorted(p.roles.map((id) => resolve(id, 'role'))),
  }));
  const after = {
    people: members.sort((a, b) => (a.personId < b.personId ? -1 : 1)),
    genres: sorted(edit.genres.map((id) => resolve(id, 'genre'))),
    keywords: sorted(edit.keywords.map((id) => resolve(id, 'keyword'))),
  };
  const termIds = complete();
  apply(db, target, before, after);
  return {
    target,
    before,
    after,
    newPeople,
    newTerms,
    termIds,
    basis: termBasis(db, [before, after], newTerms),
  };
}

function materialHeld(sessionId: string, ids: ReadonlySet<string>, frameId: string) {
  if (ids.size === 0) return false;
  for (const scope of readHistory().books.get(sessionId)?.keys() ?? [])
    if (historyHoldsIds(sessionId, scope, ids, frameId)) return true;
  return false;
}

// Host revision, generation, receipt, shared scopes and file holds belong to
// the surrounding single-material transaction. Do not mutate its prior frame.
export function replayRelations(
  db: Db,
  sessionId: string,
  change: MaterialChange,
  undo: boolean,
  frameId: string,
): MaterialChange {
  const { target, before, after, newPeople, newTerms, basis } = change;
  if (
    !db.inTransaction ||
    !same(readRelations(db, target), undo ? after : before) ||
    !same(termBasis(db, [before, after], newTerms), basis)
  )
    stale();
  if (undo) {
    if (materialHeld(sessionId, new Set([...newPeople, ...newTerms].map((row) => row.id)), frameId))
      stale();
    apply(db, target, after, before);
  }
  const result = {
    ...change,
    newPeople: replayPeople(db, newPeople, undo),
    newTerms: replayTerms(db, newTerms, undo),
  };
  if (!undo) apply(db, target, before, after);
  return result;
}

export function materialReceipt(change: MaterialChange) {
  return {
    people: Object.fromEntries(
      change.newPeople.map(({ draftId, id, state }) => [
        draftId,
        { id, revisions: state.stamp.revisions },
      ]),
    ),
    terms: change.termIds,
  } satisfies import('./materialTypes').MaterialReceipt;
}
