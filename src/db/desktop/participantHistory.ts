import type Database from 'better-sqlite3';
import { editHistory } from './sessionHistory';
import { getProjectIdentity } from './projectIdentity';
import type { State, Stamp } from './participantWriteRows';
import type { Profile } from './speakers';

type Db = InstanceType<typeof Database>;

// An inverse changes version counters even when it reinstates identical content.
// Rebase only the matching endpoint, never a stale edit of the same identity.
export function advanceParticipant(
  state: State | null,
  expected: number,
  next: Pick<Profile, 'profileRevision' | 'updatedAt'> & Partial<Stamp>,
) {
  if (!state || state.stamp.profileRevision !== expected) return;
  const { profileRevision, updatedAt, revisions, evidenceRevision } = next;
  state.stamp = {
    ...state.stamp,
    profileRevision,
    updatedAt,
    ...(revisions ? { revisions: { ...revisions } } : {}),
    ...(evidenceRevision === undefined ? {} : { evidenceRevision }),
  };
}

export function retargetParticipant(
  db: Db,
  sessionId: string,
  id: string,
  redo: boolean,
  prior: Stamp,
  next: Stamp,
) {
  const stack = editHistory()
    .books.get(sessionId)
    ?.get(`project/${getProjectIdentity(db)!.id}`)?.[redo ? 'redo' : 'undo'];
  if (!stack) throw Error('participant is stale');
  let adjacent = true;
  const pending = new Set(Object.keys(prior.revisions));
  for (let i = stack.length - 2; i >= 0; i--) {
    const edit = stack[i]!.edit;
    if (edit.kind === 'participant' && edit.undo.id === id) {
      const end = redo ? edit.undo.before : edit.undo.after;
      // Speaker patches do not edit proof links. Propagate this counter across them.
      if (end && end.stamp.evidenceRevision === prior.evidenceRevision)
        end.stamp.evidenceRevision = next.evidenceRevision;
      if (adjacent) advanceParticipant(end, prior.profileRevision, next);
      return;
    }
    if (edit.kind === 'manuscriptCreate') {
      const row = edit.undo.people?.entries.find((p) => p.id === id)?.profile;
      if (!row) continue;
      if (row.evidence_revision === prior.evidenceRevision)
        row.evidence_revision = next.evidenceRevision;
      if (adjacent && row.profile_revision === prior.profileRevision) {
        row.profile_revision = next.profileRevision;
        row.updated_at = next.updatedAt;
        row.field_revisions_json = JSON.stringify(next.revisions);
      }
      return;
    }
    if (edit.kind !== 'speaker' || edit.undo.id !== id) continue;
    const u = edit.undo;
    if ('created' in u) {
      if (u.evidenceRevision === prior.evidenceRevision) u.evidenceRevision = next.evidenceRevision;
      if (adjacent && u.created.profileRevision === prior.profileRevision) {
        u.created.profileRevision = next.profileRevision;
        u.created.updatedAt = next.updatedAt;
      }
      for (const field of Object.keys(next.revisions) as (keyof Stamp['revisions'])[])
        if (pending.has(field) && u.created.revisions[field] === prior.revisions[field])
          u.created.revisions[field] = next.revisions[field];
      return;
    }
    if (adjacent && u.revision === prior.profileRevision) u.revision = next.profileRevision;
    adjacent = false;
    for (const delta of u.changes) {
      const key = delta.field;
      if (key === 'projectRoles' || key === 'catalogLanguages' || !pending.delete(key)) continue;
      if (delta.revision === prior.revisions[key]) delta.revision = next.revisions[key];
    }
  }
}
