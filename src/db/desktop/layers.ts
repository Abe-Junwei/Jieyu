import type { ConversionSource } from '../../types/conversionSource';
import { parseConversionSource } from './conversionSource';
import { rejectPendingSourceEdit } from './sourceAlignmentGuard';
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { writeRequiredFieldValues } from './customFields';
import { insertHostLinks } from './layerHosts';
import { readStringMap } from './stringMap';
import { insertLayerLanguageMembers, type LayerLanguageMember } from './layerLanguages';
import { assertSelectableLanguage } from './projectLanguages';

type SqliteDatabase = InstanceType<typeof Database>;

export interface Layer {
  conversionSource?: ConversionSource;
  id: string;
  manuscriptId: string;
  key: string;
  name: Record<string, string>;
  tierType: string;
  contentType: string;
  languageId: string | null;
  orthographyId: string | null;
  orthographyName: Record<string, string> | null;
  orthographyScriptTag: string | null;
  orthographyFont?: string;
  parentId: string | null;
  modality: string;
  sortOrder: number;
  isDefault?: boolean;
  laneHeight: number | null;
  displayFont: string | null;
  displayFontSize: number | null;
  displayBold: boolean;
  displayItalic: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LayerCreate {
  manuscriptId: string;
  key: string;
  name: Record<string, string>;
  tierType: string;
  contentType: string;
  languageId?: string | null;
  orthographyId?: string | null;
  languages?: LayerLanguageMember[];
  parentId?: string | null;
  sortOrder?: number;
  fieldValues?: Record<string, unknown>;
  /** Transcription layers this text layer reads units from. First preferred, else the first. */
  hosts?: LayerHostInput[];
}

export type LayerLinkType = 'direct' | 'free' | 'literal' | 'pedagogical';

export interface LayerHostInput {
  hostLayerId: string;
  linkType?: LayerLinkType;
  preferred?: boolean;
}

export interface LayerLink {
  layerId: string;
  hostLayerId: string;
  linkType: LayerLinkType;
  isPreferred: boolean;
  sortOrder: number;
}

const ORTHOGRAPHY_ID = 'layer_languages.orthography_id';
const LANGUAGE_JOIN =
  'LEFT JOIN layer_languages ON layer_languages.layer_id = layers.id AND layer_languages.language_id = layers.language_id';
const LAYER_COLUMNS = `layers.id, layers.manuscript_id, layers.key, layers.name_json, layers.tier_type,
              layers.content_type, layers.language_id, ${ORTHOGRAPHY_ID} AS orthography_id, layers.parent_id,
              layers.modality, layers.sort_order, layers.lane_height, layers.display_font,
              layers.display_font_size, layers.display_bold, layers.display_italic,
              orthographies.name_json AS orthography_name_json,
              orthographies.script_tag AS orthography_script_tag,
              json_extract(orthographies.font_preferences_json,'$.family') AS orthography_font,
              layers.created_at, layers.updated_at, layers.is_default, layers.conversion_source_json`;

interface LayerRow {
  conversion_source_json: string | null;
  id: string;
  manuscript_id: string;
  key: string;
  name_json: string;
  tier_type: string;
  content_type: string;
  language_id: string | null;
  orthography_id: string | null;
  orthography_name_json: string | null;
  orthography_script_tag: string | null;
  orthography_font: unknown;
  parent_id: string | null;
  modality: string;
  sort_order: number;
  is_default: 0 | 1;
  lane_height: number | null;
  display_font: string | null;
  display_font_size: number | null;
  display_bold: number | null;
  display_italic: number | null;
  created_at: string;
  updated_at: string;
}

export function createLayer(
  db: SqliteDatabase,
  input: LayerCreate,
  retainedLanguages: ReadonlySet<string> = new Set(),
): Layer {
  rejectPendingSourceEdit(db, input.manuscriptId);
  if (
    input.tierType === 'time-aligned' &&
    input.contentType === 'transcription' &&
    (input.hosts?.length ?? 0) > 0
  ) {
    throw new Error('time-aligned transcription cannot have hosts');
  }
  const members =
    input.languages ??
    (input.languageId == null
      ? []
      : [{ languageId: input.languageId, orthographyId: input.orthographyId ?? null }]);
  if (
    input.languages !== undefined &&
    input.orthographyId !== undefined &&
    (members.find((member) => member.languageId === input.languageId)?.orthographyId ?? null) !==
      input.orthographyId
  )
    throw new Error('default orthography conflicts with layer member');
  const id = randomUUID();
  const now = new Date().toISOString();
  const write = db.transaction(() => {
    for (const member of members)
      assertSelectableLanguage(db, member.languageId, retainedLanguages);
    db.prepare(
      `INSERT INTO layers (
        id, manuscript_id, key, name_json, tier_type, content_type,
        language_id, parent_id, sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.manuscriptId,
      input.key,
      JSON.stringify(input.name),
      input.tierType,
      input.contentType,
      input.languageId ?? null,
      input.parentId ?? null,
      input.sortOrder ?? 0,
      now,
      now,
    );
    insertLayerLanguageMembers(db, id, input.languageId ?? null, members);
    writeRequiredFieldValues(db, 'layer', id, input.fieldValues);
    insertHostLinks(db, id, input.manuscriptId, input.hosts ?? [], now);
    const layer = getLayer(db, id);
    if (!layer) throw new Error('layer readback failed');
    return layer;
  });
  return write();
}

export function listLayers(db: SqliteDatabase, manuscriptId: string): Layer[] {
  const rows = db
    .prepare(
      `SELECT ${LAYER_COLUMNS}
       FROM layers
       ${LANGUAGE_JOIN}
       LEFT JOIN orthographies ON orthographies.id = ${ORTHOGRAPHY_ID}
       JOIN manuscripts ON manuscripts.id = layers.manuscript_id
       WHERE layers.manuscript_id = ? AND manuscripts.deleted_at IS NULL
         AND layers.deleted_at IS NULL
       ORDER BY layers.sort_order, layers.id`,
    )
    .all(manuscriptId) as LayerRow[];
  return rows.map(mapLayer);
}

export function getLayer(db: SqliteDatabase, id: string): Layer | null {
  const row = db
    .prepare(
      `SELECT ${LAYER_COLUMNS}
       FROM layers
       ${LANGUAGE_JOIN}
       LEFT JOIN orthographies ON orthographies.id = ${ORTHOGRAPHY_ID}
       JOIN manuscripts ON manuscripts.id = layers.manuscript_id
       WHERE layers.id = ? AND manuscripts.deleted_at IS NULL`,
    )
    .get(id) as LayerRow | undefined;
  if (!row) return null;
  return mapLayer(row);
}

export function listLayerLinks(db: SqliteDatabase, manuscriptId: string): LayerLink[] {
  const rows = db
    .prepare(
      `SELECT layer_links.layer_id, layer_links.host_layer_id, layer_links.link_type,
              layer_links.is_preferred, layer_links.sort_order
       FROM layer_links
       JOIN manuscripts ON manuscripts.id = layer_links.manuscript_id
       JOIN layers AS child ON child.id = layer_links.layer_id AND child.deleted_at IS NULL
       JOIN layers AS host ON host.id = layer_links.host_layer_id AND host.deleted_at IS NULL
       WHERE layer_links.manuscript_id = ? AND manuscripts.deleted_at IS NULL
       ORDER BY layer_links.layer_id, layer_links.sort_order, layer_links.host_layer_id`,
    )
    .all(manuscriptId) as Array<{
    layer_id: string;
    host_layer_id: string;
    link_type: LayerLinkType;
    is_preferred: number;
    sort_order: number;
  }>;
  return rows.map((row) => ({
    layerId: row.layer_id,
    hostLayerId: row.host_layer_id,
    linkType: row.link_type,
    isPreferred: row.is_preferred === 1,
    sortOrder: row.sort_order,
  }));
}

function mapLayer(row: LayerRow): Layer {
  return {
    ...(row.conversion_source_json !== null && {
      conversionSource: parseConversionSource(row.conversion_source_json),
    }),
    id: row.id,
    manuscriptId: row.manuscript_id,
    key: row.key,
    name: readStringMap(row.name_json),
    tierType: row.tier_type,
    contentType: row.content_type,
    languageId: row.language_id,
    orthographyId: row.orthography_id,
    orthographyName:
      row.orthography_name_json === null ? null : readStringMap(row.orthography_name_json),
    orthographyScriptTag: row.orthography_script_tag,
    ...(typeof row.orthography_font === 'string' ? { orthographyFont: row.orthography_font } : {}),
    parentId: row.parent_id,
    modality: row.modality,
    sortOrder: row.sort_order,
    isDefault: row.is_default === 1,
    laneHeight: row.lane_height,
    displayFont: row.display_font,
    displayFontSize: row.display_font_size,
    displayBold: row.display_bold === 1,
    displayItalic: row.display_italic === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
