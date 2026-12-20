import type Database from 'better-sqlite3';
type Db = InstanceType<typeof Database>;
// References without a SQLite foreign key. Inspect only custom fields in lexemes and analysis candidates,
// including restorable snapshots. Other import residue is not a live reference.
export const fieldReferenceIds = `
 SELECT j.atom AS id FROM languages l,json_tree(l.custom_fields_json) j
 WHERE j.key IN ('targetId','unitId')
 UNION ALL SELECT j.atom AS id FROM lexemes x,json_tree(x.jieyu_json,'$.customFields') j
 WHERE j.key IN ('targetId','unitId')
 UNION ALL SELECT j.atom AS id FROM lexemes x,json_tree(x.jieyu_json,'$.senseCustomFields') j
 WHERE j.key IN ('targetId','unitId')
 UNION ALL SELECT j.atom AS id FROM analysis_candidates c,json_each(c.graph_json,'$.nodes') n,
 json_tree(n.value,'$.customFields') j WHERE j.key IN ('targetId','unitId')
 UNION ALL SELECT j.atom AS id FROM analysis_candidates c,json_each(c.graph_json,'$.relations') r,
 json_tree(r.value,'$.customFields') j WHERE j.key IN ('targetId','unitId')
 UNION ALL SELECT j.atom AS id FROM units u,json_each(u.analysis_graph_json,'$.nodes') n,
 json_tree(n.value,'$.customFields') j WHERE j.key IN ('targetId','unitId')
 UNION ALL SELECT j.atom AS id FROM units u,json_each(u.analysis_graph_json,'$.relations') r,
 json_tree(r.value,'$.customFields') j WHERE j.key IN ('targetId','unitId')
 UNION ALL SELECT j.atom AS id FROM custom_field_values v,json_tree(v.value_json) j WHERE j.key IN ('targetId','unitId')
 UNION ALL SELECT j.atom AS id FROM custom_field_definitions d,json_tree(d.default_value_json) j WHERE j.key IN ('targetId','unitId')`;

/** For undoing a creation, even a later roster or profile link belongs to a different edit. */
export function isPersonReferenced(db: Db, id: string): boolean {
  return (
    db
      .prepare(
        `SELECT 1 FROM units WHERE speaker_id=@id
 UNION ALL SELECT 1 FROM unit_recipients WHERE person_id=@id
 UNION ALL SELECT 1 FROM layer_lane_locks WHERE speaker_id=@id
 UNION ALL SELECT 1 FROM project_members WHERE person_id=@id
 UNION ALL SELECT 1 FROM person_languages WHERE person_id=@id
 UNION ALL SELECT 1 FROM asset_people WHERE person_id=@id
 UNION ALL SELECT 1 FROM manuscript_people WHERE person_id=@id
 UNION ALL SELECT 1 FROM speaker_consent_evidence WHERE speaker_id=@id
 UNION ALL SELECT 1 FROM custom_field_values WHERE target_type='speaker' AND target_id=@id
 UNION ALL SELECT 1 FROM (${fieldReferenceIds}) WHERE id=@id
 LIMIT 1`,
      )
      .get({ id }) !== undefined
  );
}
