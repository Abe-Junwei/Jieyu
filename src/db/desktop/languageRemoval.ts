import { languageChoicePaths, languageChoiceRows } from './languageChoices';
import type Database from 'better-sqlite3';
import { languageReferenceDefinitions } from './customFields';
import { editDigest } from './editReceipts';
import { readLayerLanguageMembers } from './layerMetadata';
import { readStringMap } from './stringMap';
import { projectTextLanguages } from './textLanguageRanges';
import { readTextLanguageRanges } from './textLanguageWrite';

type Db = InstanceType<typeof Database>;
export interface LanguageRemovalUse {
  kind:
    | 'manuscript'
    | 'layer'
    | 'text'
    | 'evidence'
    | 'child'
    | 'orthography'
    | 'place'
    | 'observation'
    | 'asset'
    | 'speaker'
    | 'field';
  name: string;
  manuscriptId?: string;
  layerId?: string;
  layerName?: string;
  blocked: boolean;
  role?: 'object' | 'working';
  replacement?: string;
  reason?: 'required' | 'trash' | 'implicit';
}
export interface LanguageRemoval {
  id: string;
  token: string;
  uses: LanguageRemovalUse[];
}
function display(map: Record<string, string>) {
  return map.und ?? map['zh-CN'] ?? map.en ?? Object.values(map)[0] ?? '';
}
function otherReferences(db: Db, id: string, path: (id: string) => string) {
  const uses: LanguageRemovalUse[] = [];
  const rows = db
    .prepare(
      `SELECT 'child' kind,id label FROM languages WHERE parent_id=?1
    UNION ALL SELECT 'orthography',name_json FROM orthographies WHERE language_id=?1
    UNION ALL SELECT 'place',COALESCE(NULLIF(description,''),country_code,id) FROM language_distribution_places WHERE language_id=?1
    UNION ALL SELECT 'observation',COALESCE(NULLIF(source,''),year,kind) FROM language_observations WHERE language_id=?1
    UNION ALL SELECT 'asset',a.display_name FROM fieldwork_asset_languages f JOIN project_assets a ON a.id=f.asset_id WHERE f.language_id=?1
    UNION ALL SELECT 'speaker',COALESCE(s.pseudonym,CASE WHEN s.access_rights IN ('restricted','confidential') OR s.consent_status IN ('withdrawn','refused') THEN s.code ELSE s.name END,s.code) FROM speakers s JOIN person_languages p ON p.person_id=s.id WHERE p.language_id=?1
    ORDER BY 1,2`,
    )
    .all({ 1: id }) as { kind: LanguageRemovalUse['kind']; label: string }[];
  for (const { kind, label } of rows)
    uses.push({
      kind,
      blocked: true,
      name:
        kind === 'child'
          ? path(label)
          : kind === 'orthography'
            ? display(readStringMap(label))
            : String(label),
    });
  for (const field of languageReferenceDefinitions(db, id))
    uses.push({ kind: 'field', name: display(field.name), blocked: true });
  return uses;
}
// Only gaps between marks inherit the default. Use the same UTF-16 projection as the text editor.
export function layerUsesDefault(db: Db, layerId: string, defaultId: string) {
  const texts = db
    .prepare("SELECT id,body FROM unit_texts WHERE layer_id=? AND body<>''")
    .iterate(layerId) as Iterable<{ id: string; body: string }>;
  for (const { id, body } of texts) {
    const ranges = readTextLanguageRanges(db, id);
    if (projectTextLanguages(body, ranges, defaultId).some((part) => part.state === 'implicit'))
      return true;
  }
  return false;
}
export function readLanguageRemoval(
  db: Db,
  id: string,
  retiring: ReadonlySet<string> = new Set([id]),
): LanguageRemoval {
  let paths: ReturnType<typeof languageChoicePaths> | undefined;
  const path = (key: string) => {
    paths ??= languageChoicePaths(languageChoiceRows(db), (name) => display(readStringMap(name)));
    return paths.get(key)?.path ?? key;
  };
  const uses = otherReferences(db, id, path);
  const manuscripts = db
    .prepare(
      `SELECT m.id,m.title_json,m.metadata_revision,m.lifecycle_generation,m.deleted_at,ml.role,
    EXISTS(SELECT 1 FROM manuscript_languages r WHERE r.manuscript_id=m.id AND r.role=ml.role AND r.language_id NOT IN (SELECT value FROM json_each(?))) AS retained
    FROM manuscript_languages ml JOIN manuscripts m ON m.id=ml.manuscript_id
    WHERE ml.language_id=? ORDER BY m.id,ml.role`,
    )
    .all(JSON.stringify([...retiring]), id) as {
    id: string;
    title_json: string;
    role: 'object' | 'working';
    deleted_at: string | null;
    retained: number;
  }[];
  for (const row of manuscripts) {
    const reason = row.deleted_at !== null ? 'trash' : row.retained === 0 ? 'required' : undefined;
    uses.push({
      kind: 'manuscript',
      name: display(readStringMap(row.title_json)),
      manuscriptId: row.id,
      role: row.role,
      blocked: reason !== undefined,
      ...(reason !== undefined ? { reason } : {}),
    });
  }
  const layers = db
    .prepare(
      `SELECT m.id manuscriptId,m.title_json,l.id layerId,l.name_json,l.language_id,
    m.deleted_at IS NOT NULL OR l.deleted_at IS NOT NULL AS trash,
    EXISTS(SELECT 1 FROM unit_text_language_ranges WHERE layer_id=l.id AND language_id=?1) AS marked,
    EXISTS(SELECT 1 FROM unit_text_language_evidence WHERE layer_id=l.id AND language_id=?1) AS evidence
    FROM layer_languages ll JOIN layers l ON l.id=ll.layer_id JOIN manuscripts m ON m.id=l.manuscript_id
    WHERE ll.language_id=?1 ORDER BY m.id,l.id`,
    )
    .all({ 1: id }) as {
    manuscriptId: string;
    title_json: string;
    layerId: string;
    name_json: string;
    language_id: string | null;
    trash: number;
    marked: number;
    evidence: number;
  }[];
  const configurations = layers.map((row) => {
    const { manuscriptId, layerId } = row;
    const location = {
      manuscriptId,
      layerId,
      name: display(readStringMap(row.title_json)),
      layerName: display(readStringMap(row.name_json)),
    };
    const members = readLayerLanguageMembers(db, layerId);
    const fallback = members.find((m) => !retiring.has(m.languageId));
    const implicit = row.language_id === id && layerUsesDefault(db, layerId, id);
    const reason =
      row.trash === 1 ? 'trash' : !fallback || row.language_id === null ? 'required' : undefined;
    const replacement =
      row.language_id === id && fallback && !implicit && reason === undefined
        ? path(fallback.languageId)
        : undefined;
    uses.push({
      ...location,
      kind: 'layer',
      blocked: reason !== undefined,
      ...(reason !== undefined ? { reason } : {}),
      ...(replacement !== undefined ? { replacement } : {}),
    });
    if (row.marked === 1 || implicit)
      uses.push({
        ...location,
        kind: 'text',
        blocked: true,
        ...(row.trash === 1
          ? { reason: 'trash' as const }
          : implicit && row.marked === 0
            ? { reason: 'implicit' as const }
            : {}),
      });
    if (row.evidence === 1)
      uses.push({
        ...location,
        kind: 'evidence',
        blocked: true,
        ...(row.trash === 1 ? { reason: 'trash' as const } : {}),
      });
    return members;
  });
  return {
    id,
    uses,
    token: editDigest('language-removal', {
      id,
      retiring: [...retiring].sort(),
      uses,
      manuscripts,
      layers,
      configurations,
    }),
  };
}
