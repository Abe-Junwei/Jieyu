import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { codeKey } from './personSerials';
import { applyTerms, provisionRoles, same } from './participantWriteRelations';
import type { MaterialEdit, MaterialTerm, MaterialRelations } from './materialTypes';
import { participantRoles } from './participantTypes';
type Db = InstanceType<typeof Database>;
type Kind = MaterialTerm['kind'];
type Created = MaterialTerm & { draftId: string };
function conflict(): never {
  throw Error('material term conflict');
}
function read(db: Db, id: string, kind: Kind): MaterialTerm {
  const t = db
    .prepare('SELECT label,revision,is_builtin FROM participant_terms WHERE id=? AND kind=?')
    .get(id, kind) as { label: string; revision: number; is_builtin: number } | undefined;
  if (!t) conflict();
  return { id, kind, label: t.label, revision: t.revision, builtin: t.is_builtin === 1 };
}
function insert(db: Db, t: MaterialTerm) {
  db.prepare(
    'INSERT INTO participant_terms(id,kind,label,name_key,revision) VALUES(?,?,?,?,?)',
  ).run(t.id, t.kind, t.label, codeKey(t.label), t.revision);
  if (!same(read(db, t.id, t.kind), t)) conflict();
}
export function termResolver(db: Db, edit: MaterialEdit) {
  const newTerms: Created[] = [];
  const drafts = new Map(edit.newTerms.map((r) => [r.draftId, r]));
  if (drafts.size !== edit.newTerms.length) conflict();
  const used = new Set<string>();
  function resolve(id: string, kind: Kind): string {
    const item = drafts.get(id);
    if (item) {
      if (item.kind !== kind || typeof item.label !== 'string' || item.label.trim() === '')
        conflict();
      used.add(id);
      const label = item.label.trim();
      const prior = db
        .prepare('SELECT id FROM participant_terms WHERE kind=? AND name_key=?')
        .get(kind, codeKey(label)) as { id: string } | undefined;
      if (prior) return prior.id;
      if (kind === 'role') provisionRoles(db, [], [label]);
      const term = { id: randomUUID(), kind, label, builtin: false, revision: 0, draftId: id };
      insert(db, { id: term.id, kind, label, builtin: false, revision: 0 });
      newTerms.push(term);
      return term.id;
    }
    if (kind === 'role' && participantRoles.some((r) => r === id))
      applyTerms(db, provisionRoles(db, [id], []).added, true);
    const t = read(db, id, kind);
    if (
      t.revision !== edit.termRevisions[id] &&
      !(t.builtin && edit.termRevisions[id] === undefined)
    )
      conflict();
    return id;
  }
  return {
    resolve,
    newTerms,
    complete() {
      if (used.size !== drafts.size) conflict();
    },
  };
}
export function termBasis(db: Db, sets: MaterialRelations[], created: Created[]) {
  const terms = new Map<string, MaterialTerm>();
  function add(id: string, kind: Kind) {
    if (!created.some((t) => t.id === id)) terms.set(id, read(db, id, kind));
  }
  for (const set of sets) {
    for (const p of set.people) for (const id of p.roles) add(id, 'role');
    for (const id of set.genres) add(id, 'genre');
    for (const id of set.keywords) add(id, 'keyword');
  }
  return [...terms.values()];
}
export function replayTerms(db: Db, created: Created[], undo: boolean) {
  return created.map(({ draftId, ...term }) => {
    if (undo) {
      if (!same(read(db, term.id, term.kind), term) || term.builtin) conflict();
      if (
        db
          .prepare('DELETE FROM participant_terms WHERE id=? AND is_builtin=0 AND name_key=?')
          .run(term.id, codeKey(term.label)).changes !== 1
      )
        conflict();
    } else {
      term.revision++;
      insert(db, term);
    }
    return { draftId, ...term };
  });
}
