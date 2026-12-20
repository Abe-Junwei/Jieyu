// References without a SQLite foreign key. Inspect only custom fields in lexemes and analysis candidates,
// including restorable snapshots. Other import residue is not a live reference.
export const inlineReference = `
 SELECT 1 FROM languages l,json_tree(l.custom_fields_json) j
 WHERE j.key IN ('targetId','unitId') AND j.atom=@id
 UNION ALL SELECT 1 FROM lexemes x,json_tree(x.jieyu_json,'$.customFields') j
 WHERE j.key IN ('targetId','unitId') AND j.atom=@id
 UNION ALL SELECT 1 FROM lexemes x,json_tree(x.jieyu_json,'$.senseCustomFields') j
 WHERE j.key IN ('targetId','unitId') AND j.atom=@id
 UNION ALL SELECT 1 FROM analysis_candidates c,json_each(c.graph_json,'$.nodes') n,
 json_tree(n.value,'$.customFields') j WHERE j.key IN ('targetId','unitId') AND j.atom=@id
 UNION ALL SELECT 1 FROM analysis_candidates c,json_each(c.graph_json,'$.relations') r,
 json_tree(r.value,'$.customFields') j WHERE j.key IN ('targetId','unitId') AND j.atom=@id`;
