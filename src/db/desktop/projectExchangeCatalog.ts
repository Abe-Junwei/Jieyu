import { inlineCustomFields } from './inlineCustomFields';

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

function addIds(target: Set<string>, ...values: unknown[]): void {
  for (const value of values) if (typeof value === 'string') target.add(value);
}

export function projectManuscriptCatalog(tables: Tables, scope: 'all' | 'used' = 'all') {
  const languages = new Set<string>();
  const orthographies = new Set<string>();
  const bridges = new Set<string>();
  const speakers = new Set<string>();
  const projectRoles = tables.project_languages ?? [];
  const catalog = new Map((tables.languages ?? []).map((row) => [row.id, row]));
  const definitions = new Map((tables.custom_field_definitions ?? []).map((row) => [row.id, row]));
  const retained = new Set<unknown>();

  const dependencies = new Map([
    ['language', languages],
    ['orthography', orthographies],
    ['orthography-bridge', bridges],
    ['speaker', speakers],
  ]);
  function addReferences(value: unknown) {
    for (const ref of Array.isArray(value) ? value : [value]) {
      if (typeof ref !== 'object' || ref === null) continue;
      const { targetType, targetId } = ref as Row;
      const ids = typeof targetType === 'string' ? dependencies.get(targetType) : undefined;
      if (ids) addIds(ids, targetId);
    }
  }
  // Video shares only carry definitions used by the retained annotations and languages.
  function includeDefinition(id: unknown) {
    const field = definitions.get(id);
    if (!field || (scope === 'used' && field.target_type === 'speaker')) return false;
    if (!retained.has(id)) {
      retained.add(id);
      if (field.field_type === 'ref' && typeof field.default_value_json === 'string')
        addReferences(JSON.parse(field.default_value_json));
    }
    return field.field_type === 'ref';
  }
  function addFieldReferences(fields: unknown) {
    if (typeof fields !== 'object' || fields === null || Array.isArray(fields)) return;
    for (const [id, value] of Object.entries(fields))
      if (includeDefinition(id)) addReferences(value);
  }

  if (scope === 'all') for (const id of definitions.keys()) includeDefinition(id);
  for (const name of [
    'manuscript_languages',
    'layer_languages',
    'fieldwork_asset_languages',
    'unit_text_language_ranges',
    'unit_text_language_evidence',
    'layers',
  ]) {
    for (const row of tables[name] ?? []) {
      addIds(languages, row.language_id);
      addIds(orthographies, row.orthography_id);
      addIds(bridges, row.bridge_id);
    }
  }
  for (const row of [...(tables.units ?? []), ...(tables.layer_lane_locks ?? [])])
    addIds(speakers, row.speaker_id);
  for (const name of ['asset_people', 'manuscript_people', 'unit_recipients'])
    for (const row of tables[name] ?? []) addIds(speakers, row.person_id);
  for (const row of tables.analysis_candidates ?? [])
    for (const fields of inlineCustomFields({ analysis_graph_json: row.graph_json }))
      addFieldReferences(fields);
  for (const table of ['units', 'lexemes'])
    for (const row of tables[table] ?? [])
      for (const fields of inlineCustomFields(row)) addFieldReferences(fields);
  const customValues = tables.custom_field_values ?? [];
  let previousCount = -1;
  const count = () => languages.size + orthographies.size + bridges.size + speakers.size;
  while (previousCount !== count()) {
    previousCount = count();
    for (const row of customValues) {
      const owners =
        typeof row.target_type === 'string' ? dependencies.get(row.target_type) : undefined;
      if (owners && !owners.has(String(row.target_id))) continue;
      if (includeDefinition(row.definition_id) && typeof row.value_json === 'string')
        addReferences(JSON.parse(row.value_json));
    }
    for (const row of tables.person_languages ?? []) {
      if (speakers.has(String(row.person_id))) addIds(languages, row.language_id);
    }
    for (const row of tables.orthography_bridges ?? []) {
      if (bridges.has(String(row.id)))
        addIds(orthographies, row.source_orthography_id, row.target_orthography_id);
    }
    for (const row of tables.orthographies ?? []) {
      if (orthographies.has(String(row.id))) addIds(languages, row.language_id);
    }
    for (const id of languages) {
      const row = catalog.get(id);
      if (!row) throw Error('manuscript package language reference is missing');
      addIds(languages, row.parent_id);
      if (typeof row.custom_fields_json === 'string')
        addFieldReferences(JSON.parse(row.custom_fields_json));
    }
    for (const row of projectRoles) {
      if (languages.has(String(row.language_id))) addIds(orthographies, row.orthography_id);
    }
    for (const role of ['object', 'working']) {
      if (projectRoles.some((row) => row.role === role && languages.has(String(row.language_id))))
        continue;
      const first = projectRoles
        .filter((row) => row.role === role)
        .sort((a, b) => Number(a.sort_order) - Number(b.sort_order))[0];
      addIds(languages, first?.language_id);
    }
  }

  tables.languages = keepIds(tables.languages, languages);
  tables.orthographies = keepIds(tables.orthographies, orthographies);
  tables.orthography_bridges = keepIds(tables.orthography_bridges, bridges);
  tables.speakers = keepIds(tables.speakers, speakers);
  for (const name of [
    'project_languages',
    'project_language_display',
    'language_display_names',
    'language_aliases',
    'language_catalog_history',
    'language_distribution_places',
    'language_observations',
  ]) {
    tables[name] = (tables[name] ?? []).filter((row) => languages.has(String(row.language_id)));
  }
  tables.custom_field_values = customValues.filter((row) => {
    const owners =
      typeof row.target_type === 'string' ? dependencies.get(row.target_type) : undefined;
    return !owners || owners.has(String(row.target_id));
  });
  return retained;
}

function keepIds(rows: Row[] | undefined, ids: Set<string>): Row[] {
  const filtered = (rows ?? []).filter((row) => ids.has(String(row.id)));
  if (filtered.length !== ids.size) throw Error('manuscript package catalog reference is missing');
  return filtered;
}
