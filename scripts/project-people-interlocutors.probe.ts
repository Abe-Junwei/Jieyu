import type { Assignment, Change, Db, Step } from './project-people-command.probe';

type Identity = {
  speaker: string | null;
  range: 'everyone' | 'unknown' | null;
  recipients: string[];
};
type Root = { id: string; layer: string; tree: string[]; identity: Identity };

function roots(db: Db, manuscript: string, ids: string[]): Root[] {
  const tree = db.prepare(`WITH RECURSIVE subtree(id,depth) AS (
 SELECT id,0 FROM units WHERE id=? AND parent_unit_id IS NULL
 UNION ALL SELECT u.id,s.depth+1 FROM units u JOIN subtree s ON u.parent_unit_id=s.id)
 SELECT u.id,u.speaker_id,u.audience,u.layer_id,l.manuscript_id,l.deleted_at AS layer_deleted,m.deleted_at AS manuscript_deleted
 FROM subtree s JOIN units u ON u.id=s.id JOIN layers l ON u.layer_id=l.id
 JOIN manuscripts m ON m.id=l.manuscript_id ORDER BY s.depth,u.id`);
  const recipients = db.prepare(
    'SELECT person_id FROM unit_recipients WHERE unit_id=? ORDER BY person_id',
  );
  const result = ids.map((id) => {
    const rows = tree.all(id) as {
      id: string;
      speaker_id: string | null;
      audience: Identity['range'];
      layer_id: string;
      manuscript_id: string;
      layer_deleted: string | null;
      manuscript_deleted: string | null;
    }[];
    const root = rows[0];
    if (
      !root ||
      rows.some(
        (r) =>
          r.manuscript_id !== manuscript ||
          r.layer_deleted !== null ||
          r.manuscript_deleted !== null,
      )
    )
      throw Error('invalid root');
    return {
      id,
      layer: root.layer_id,
      tree: rows.map((row) => row.id),
      identity: {
        speaker: root.speaker_id,
        range: root.audience,
        recipients: (recipients.all(id) as { person_id: string }[]).map((r) => r.person_id).sort(),
      },
    };
  });
  if (new Set(result.map((r) => r.layer)).size !== 1) throw Error('mixed layers');
  return result;
}

function conflicts({ speaker, recipients }: Identity, change: Change) {
  return change.kind === 'speaker'
    ? change.person !== null && recipients.includes(change.person)
    : change.kind === 'add' && change.person === speaker;
}

function next(current: Identity, change: Change): Identity {
  const { speaker, range, recipients } = current;
  switch (change.kind) {
    case 'speaker':
      return {
        speaker: change.person,
        range,
        recipients: recipients.filter((id) => id !== change.person),
      };
    case 'add':
      return {
        speaker: speaker === change.person ? null : speaker,
        range: null,
        recipients: [...new Set([...recipients, change.person])].sort(),
      };
    case 'remove':
      return { speaker, range, recipients: recipients.filter((id) => id !== change.person) };
    case 'range':
      return { speaker, range: change.range, recipients: [] };
  }
}

export function selectedRoots(
  db: Db,
  input: Pick<Assignment, 'manuscript' | 'roots'>,
  visible: ReadonlySet<string> | null,
) {
  const source = roots(db, input.manuscript, input.roots);
  if (visible && source.some((root) => root.tree.some((id) => !visible.has(id))))
    throw Error('hidden unit');
  return source;
}

export function planAssignment(db: Db, input: Assignment, visible: ReadonlySet<string> | null) {
  const c = input.change;
  if (
    c.kind !== 'range' &&
    c.person !== null &&
    !db.prepare('SELECT id FROM speakers WHERE id=?').get(c.person)
  )
    throw Error('missing person');
  const source = selectedRoots(db, input, visible);
  const collisions = source.filter((r) => conflicts(r.identity, c)).map((r) => r.id);
  const targets = source
    .map((root) => ({ ...root, identity: next(root.identity, c) }))
    .filter((r, i) => JSON.stringify(r.identity) !== JSON.stringify(source[i]!.identity));
  return { collisions, targets };
}

function members(root: Root) {
  const { speaker, recipients } = root.identity;
  return speaker === null ? recipients : [...recipients, speaker];
}

function replace(db: Db, manuscript: string, targets: Root[]): Step {
  const ids = targets.map((r) => r.id);
  const before = roots(db, manuscript, ids);
  const clear = db.prepare('DELETE FROM unit_recipients WHERE unit_id=?');
  const set =
    db.prepare(`UPDATE units SET speaker_id=?, audience=?,interlocutor_revision=interlocutor_revision+1,
 updated_at=? WHERE id=?`);
  const add = db.prepare('INSERT INTO unit_recipients(unit_id,person_id) VALUES(?,?)');
  const previous = db.prepare('SELECT updated_at FROM units WHERE id=?');
  let clock = Date.now();
  for (const root of before) {
    for (const id of root.tree) {
      const row = previous.get(id) as { updated_at: string };
      const time = Date.parse(row.updated_at);
      if (!Number.isFinite(time)) throw Error('invalid unit clock');
      clock = Math.max(clock, time + 1);
    }
  }
  const now = new Date(clock).toISOString();
  for (const root of targets) {
    const { speaker, range, recipients } = root.identity;
    clear.run(root.id);
    for (const id of root.tree) set.run(speaker, id === root.id ? range : null, now, id);
    for (const recipient of recipients) add.run(root.id, recipient);
  }
  if (JSON.stringify(roots(db, manuscript, ids)) !== JSON.stringify(targets))
    throw Error('assignment readback failed');
  return {
    ids,
    units: targets.flatMap((r) => r.tree),
    holds: [...before, ...targets].flatMap(members),
    reverse: () => replace(db, manuscript, before),
  };
}

export function applyAssignment(db: Db, input: Assignment, visible: ReadonlySet<string> | null) {
  const { collisions, targets } = planAssignment(db, input, visible);
  if (collisions.length && !input.confirm) throw Error('identity conflict');
  if (input.confirm && !collisions.length) throw Error('unexpected confirmation');
  return targets.length ? replace(db, input.manuscript, targets) : null;
}
