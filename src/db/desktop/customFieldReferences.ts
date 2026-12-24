import { matchingMediaName, mediaDisplayName } from './mediaDisplayName';
import { languageChoiceRows, languageChoicePaths } from './languageChoices';
import type Database from 'better-sqlite3';
import { requireDefinition } from './customFields';
import {
  CUSTOM_FIELD_TARGETS,
  type CustomFieldRef,
  type CustomFieldTarget,
} from './customFieldValidation';

export interface CustomReferenceCandidate {
  ref: CustomFieldRef;
  label: Record<string, string>;
  context: Record<string, string>;
}
export interface CustomReferencePage {
  definitionRevision: number;
  entries: CustomReferenceCandidate[];
  next: number | null;
  selected: CustomReferenceCandidate[];
}
export interface CustomReferenceSearch {
  definitionId: string;
  query: string;
  offset: number;
  selected?: CustomFieldRef[];
}
interface Source {
  from: string;
  id?: string;
  label: string;
  context?: string;
  where?: string;
  unitId?: string;
  lexemeId?: string;
}
const ACTIVE_LAYER = 'a.deleted_at IS NULL AND m.deleted_at IS NULL';
const UNIT_FROM =
  'units a JOIN layers l ON l.id=a.layer_id JOIN manuscripts m ON m.id=l.manuscript_id';
const UNIT_CONTEXT = 'm.title_json';
const SOURCES: Record<CustomFieldTarget, Source> = {
  project: { from: 'project a', label: 'a.title_json' },
  manuscript: { from: 'manuscripts a', label: 'a.title_json', where: 'a.deleted_at IS NULL' },
  layer: {
    from: 'layers a JOIN manuscripts m ON m.id=a.manuscript_id',
    label: 'a.name_json',
    context: 'm.title_json',
    where: ACTIVE_LAYER,
  },
  unit: {
    from: UNIT_FROM,
    label:
      "COALESCE((SELECT body FROM unit_texts WHERE unit_id=a.id AND layer_id=a.layer_id),(SELECT body FROM unit_texts WHERE unit_id=a.id ORDER BY layer_id LIMIT 1),'')",
    context: UNIT_CONTEXT,
    where: 'l.deleted_at IS NULL AND m.deleted_at IS NULL',
  },
  media: {
    from: 'media',
    id: 'media.id',
    label: mediaDisplayName,
    where: 'media.deleted_at IS NULL',
  },
  source: { from: 'sources a', label: 'a.label', context: 'a.external_id' },
  speaker: {
    from: 'speakers a',
    label:
      "COALESCE(a.pseudonym,CASE WHEN a.access_rights IN ('restricted','confidential') OR a.consent_status IN ('withdrawn','refused') THEN a.code ELSE a.name END,a.code)",
  },
  note: { from: 'notes a', label: 'a.content_json', where: "a.attachment='active'" },
  conversation: { from: 'conversations a', label: 'a.title', where: 'COALESCE(a.archived,0)=0' },
  message: {
    from: 'messages a JOIN conversations c ON c.id=a.conversation_id',
    label: 'a.body',
    context: 'c.title',
    where: 'COALESCE(c.archived,0)=0',
  },
  language: { from: 'languages a', label: 'a.name_json' },
  orthography: {
    from: 'orthographies a JOIN languages l ON l.id=a.language_id',
    label: 'a.name_json',
    context: 'l.name_json',
  },
  'orthography-bridge': { from: 'orthography_bridges a', label: "COALESCE(a.name_json,'{}')" },
  lexeme: {
    from: 'lexemes a',
    label: "json_extract(a.entry_json,'$.headword')",
    where: "a.kind='entry'",
  },
  'lexeme-sense': {
    from: "lexemes a, json_each(a.entry_json,'$.senses') e",
    id: "json_extract(e.value,'$.id')",
    label: "json_extract(e.value,'$.definitions[0].text')",
    context: "json_extract(a.entry_json,'$.headword')",
    lexemeId: 'a.id',
    where: "a.kind='entry'",
  },
  'analysis-node': {
    from: `${UNIT_FROM}, json_each(a.analysis_graph_json,'$.nodes') e`,
    id: "json_extract(e.value,'$.id')",
    label: "json_extract(e.value,'$.label')",
    context: UNIT_CONTEXT,
    unitId: 'a.id',
    where: 'l.deleted_at IS NULL AND m.deleted_at IS NULL',
  },
  'analysis-relation': {
    from: `${UNIT_FROM}, json_each(a.analysis_graph_json,'$.relations') e`,
    id: "json_extract(e.value,'$.id')",
    label: "json_extract(e.value,'$.label')",
    context: UNIT_CONTEXT,
    unitId: 'a.id',
    where: 'l.deleted_at IS NULL AND m.deleted_at IS NULL',
  },
};
function label(value: unknown): Record<string, string> {
  if (typeof value !== 'string' || value === '') return {};
  try {
    const parsed: unknown = JSON.parse(value);
    if (
      parsed !== null &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      Object.values(parsed).every((item) => typeof item === 'string')
    )
      return parsed as Record<string, string>;
  } catch {
    /* A normal title or transcript is not JSON. */
  }
  return { und: value };
}
interface ReferenceRow {
  type: CustomFieldTarget;
  id: string;
  label: unknown;
  context: unknown;
  unit_id: string | null;
  lexeme_id: string | null;
}
function sourceSql(type: CustomFieldTarget, searching = false): string {
  const source = SOURCES[type];
  return `SELECT '${type}' AS type, ${source.id ?? 'a.id'} AS id, ${searching && type === 'media' ? matchingMediaName : source.label} AS label,
    ${source.context ?? 'NULL'} AS context, ${source.unitId ?? 'NULL'} AS unit_id, ${source.lexemeId ?? 'NULL'} AS lexeme_id
    FROM ${source.from} WHERE ${source.where ?? '1'}`;
}
function candidate(row: ReferenceRow): CustomReferenceCandidate {
  return {
    ref: {
      targetType: row.type,
      targetId: row.id,
      ...(row.unit_id === null ? {} : { unitId: row.unit_id }),
      ...(row.lexeme_id === null ? {} : { lexemeId: row.lexeme_id }),
    },
    label:
      row.type === 'media' && typeof row.label === 'string' && row.label !== ''
        ? { und: row.label }
        : label(row.label),
    context: label(row.context),
  };
}
/** Only trusted source expressions above enter SQL; renderer supplies a definition, query and page. */
export function searchCustomReferences(
  db: InstanceType<typeof Database>,
  input: CustomReferenceSearch,
): CustomReferencePage {
  return db.transaction(() => {
    const definition = requireDefinition(db, input.definitionId);
    if (definition.fieldType !== 'ref') throw new Error('field is not a reference');
    const targets = definition.targetTypes ?? CUSTOM_FIELD_TARGETS;
    return {
      definitionRevision: definition.revision,
      ...searchReferenceCandidates(db, targets, input),
    };
  })();
}

/** Shared bounded read projection; callers choose trusted target types, never SQL expressions. */
export function searchReferenceCandidates(
  db: InstanceType<typeof Database>,
  targets: readonly CustomFieldTarget[],
  input: Pick<CustomReferenceSearch, 'query' | 'offset' | 'selected'>,
): Omit<CustomReferencePage, 'definitionRevision'> {
  // Disambiguate against the full project, even when a search returns only
  // one of two same-named nodes or the other node is on a different page.
  let paths: ReturnType<typeof referenceLanguageLabels> | undefined;
  const describe = (row: ReferenceRow) => {
    const result = candidate(row);
    if (row.type === 'language') {
      paths ??= referenceLanguageLabels(db);
      result.label = paths.get(row.id) ?? result.label;
    }
    return result;
  };
  const selected = (input.selected ?? []).map((ref) => {
    const row = db
      .prepare(
        `SELECT * FROM (${sourceSql(ref.targetType)}) WHERE id=? AND unit_id IS ? AND lexeme_id IS ?`,
      )
      .get(ref.targetId, ref.unitId ?? null, ref.lexemeId ?? null) as ReferenceRow | undefined;
    return row === undefined ? { ref, label: {}, context: {} } : describe(row);
  });
  const union = targets.map((type) => sourceSql(type, true)).join(' UNION ALL ');
  if (union === '') return { entries: [], next: null, selected };
  const pattern = (query: string) => `%${query.replace(/[\\%_]/g, '\\$&')}%`;
  const query = input.query.trim();
  const term = pattern(query);
  const normalized = pattern(query.normalize('NFKC').toLowerCase());
  const rows = db
    .prepare(
      `SELECT * FROM (${union}) AS entry WHERE id IS NOT NULL AND (COALESCE(label,'') LIKE @term ESCAPE '\\' OR COALESCE(context,'') LIKE @term ESCAPE '\\'
        OR (entry.type='language' AND EXISTS(
          SELECT 1 FROM language_aliases WHERE language_id=entry.id AND alias_type='search' AND normalized_alias LIKE @normalized ESCAPE '\\'
        ))) ORDER BY type,id,COALESCE(unit_id,''),COALESCE(lexeme_id,'') LIMIT 51 OFFSET @offset`,
    )
    .all({ term, normalized, offset: input.offset }) as ReferenceRow[];
  return {
    next: rows.length > 50 ? input.offset + 50 : null,
    entries: rows.slice(0, 50).map(describe),
    selected,
  };
}

function referenceLanguageLabels(db: InstanceType<typeof Database>) {
  const rows = languageChoiceRows(db);
  const paths = (locale: string) =>
    languageChoicePaths(rows, (json) => {
      const names = label(json);
      return names[locale] ?? names.und ?? Object.values(names)[0] ?? '';
    });
  const zh = paths('zh-CN');
  const en = paths('en-US');
  return new Map(
    rows.map(({ id }) => [id, { 'zh-CN': zh.get(id)!.path, 'en-US': en.get(id)!.path }]),
  );
}
