// Read only the proposed edit's dependencies. History has a separate, conservative guard.
import { editDigest } from '../../src/db/desktop/editReceipts';
import type { Command, Db } from './project-people-command.probe';
import { selectedRoots } from './project-people-interlocutors.probe';
import { codeKey } from './project-people.probe';

import { importBasis } from './project-people-import.probe';
export function selectionStamp(db: Db, command: Command, visible: ReadonlySet<string> | null) {
  if (command.action === 'importRows') {
    if (visible) throw Error('filtered import');
    return importBasis(db, command);
  }
  const profiles = new Set<string>(),
    roles = new Set<string>(),
    languages = new Set<string>();
  const unitIds: string[] = [];
  const deps: Record<string, unknown> = {};
  if ('manuscript' in command) {
    deps.manuscript = db
      .prepare('SELECT id,lifecycle_generation,deleted_at FROM manuscripts WHERE id=?')
      .get(command.manuscript);
    const roots = selectedRoots(db, command, visible);
    deps.roots = roots;
    for (const root of roots) {
      unitIds.push(...root.tree);
      if (root.identity.speaker) profiles.add(root.identity.speaker);
      for (const id of root.identity.recipients) profiles.add(id);
    }
    const unit = db.prepare(
      'SELECT id,layer_id,parent_unit_id,start_ms,end_ms,sort_order,speaker_id,interlocutor_revision,updated_at FROM units WHERE id=?',
    );
    deps.tree = unitIds.map((id) => unit.get(id));
    if (command.action === 'assign' && command.change.kind !== 'range' && command.change.person)
      profiles.add(command.change.person);
  }
  if ('id' in command) {
    profiles.add(command.id);
    for (const row of db
      .prepare('SELECT role FROM project_roles WHERE person_id=?')
      .all(command.id) as { role: string }[])
      roles.add(row.role);
    for (const row of db
      .prepare(
        'SELECT language_id FROM person_languages WHERE person_id=? AND language_id IS NOT NULL',
      )
      .all(command.id) as { language_id: string }[])
      languages.add(row.language_id);
  }
  if ('fields' in command) {
    for (const role of command.fields.projectRoles ?? []) roles.add(role);
    for (const id of command.fields.catalogLanguages ?? []) languages.add(id);
    if (command.fields.code)
      deps.occupied =
        db.prepare('SELECT id FROM speakers WHERE code_key=?').get(codeKey(command.fields.code)) ??
        null;
  }
  const read = (ids: Set<string>, sql: string) => {
    const query = db.prepare(sql);
    return [...ids].sort().map((id) => query.get(id) ?? null);
  };
  return editDigest('probe.scope', {
    project: db.prepare('SELECT id,roster_revision FROM project').get(),
    people: read(
      profiles,
      'SELECT id,profile_revision,evidence_revision,field_revisions_json,updated_at FROM speakers WHERE id=?',
    ),
    terms: read(roles, 'SELECT id,kind,revision FROM participant_terms WHERE id=?'),
    languages: read(languages, 'SELECT id,catalog_revision FROM languages WHERE id=?'),
    ...deps,
  });
}
