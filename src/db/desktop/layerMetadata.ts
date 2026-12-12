import { unitTextPayloadSql } from './unitTextIdentity';
import type Database from 'better-sqlite3';
import { editDigest } from './editReceipts';
import {
  assertLayerBridgeOrthography,
  replaceLayerLanguageMembers,
  setDefaultLayerOrthography,
} from './layerLanguages';
import {
  getLayer,
  listLayers,
  listLayerLinks,
  type LayerHostInput,
  type LayerLinkType,
} from './layers';
import { descendantIds, renameLayer } from './layerStructure';
import {
  clearLayerHosts,
  previewClearLayerHosts,
  previewLayerHosts,
  setLayerHosts,
} from './layerHosts';
import { assertLayerVarietyReferences } from './projectIntegrity';

type Db = InstanceType<typeof Database>;
export type VarietyRole = 'object' | 'working';
export interface LayerMetadataPatch {
  languages?: import('./layerLanguages').LayerLanguageMember[];
  name?: Record<string, string>;
  languageId?: string | null;
  orthographyId?: string | null;
  dialect?: string | null;
  vernacular?: string | null;
  varietyRole?: VarietyRole | null;
  bridgeId?: string | null;
  participantLabel?: string | null;
  dataCategory?: string | null;
  delimiter?: string | null;
  isDefault?: boolean;
  modality?: 'text' | 'audio';
  tierType?: 'time-aligned' | 'time-subdivision' | 'symbolic-subdivision' | 'symbolic-association';
  parentId?: string | null;
  hosts?: LayerHostInput[];
}
export interface LayerMetadataUpdate {
  id: string;
  operationId: string;
  baseline: string;
  patch: LayerMetadataPatch;
}

const fields = {
  dialect: 'dialect',
  vernacular: 'vernacular',
  varietyRole: 'variety_role',
  bridgeId: 'bridge_id',
  participantLabel: 'participant_label',
  dataCategory: 'data_category',
  delimiter: 'delimiter',
} as const;

export function readLayerMetadata(db: Db, id: string) {
  const layer = getLayer(db, id);
  const extra = db
    .prepare(
      `
    SELECT dialect, vernacular, variety_role AS varietyRole, bridge_id AS bridgeId,
      participant_label AS participantLabel, data_category AS dataCategory,
      delimiter, is_default AS isDefault
    FROM layers WHERE id=? AND deleted_at IS NULL
  `,
    )
    .get(id) as
    (Required<Pick<LayerMetadataPatch, keyof typeof fields>> & { isDefault: 0 | 1 }) | undefined;
  if (!layer || !extra) throw new Error('layer is missing');
  const members = db
    .prepare(
      `
    SELECT language_id AS languageId, orthography_id AS orthographyId
    FROM layer_languages WHERE layer_id=? ORDER BY sort_order
  `,
    )
    .all(id) as { languageId: string; orthographyId: string | null }[];
  const varieties = db
    .prepare(
      `
    SELECT role,language_id AS languageId,dialects_json,vernaculars_json
    FROM project_languages ORDER BY role,sort_order
  `,
    )
    .all() as {
    role: VarietyRole;
    languageId: string;
    dialects_json: string;
    vernaculars_json: string;
  }[];
  const links = listLayerLinks(db, layer.manuscriptId);
  const currentDefault = db
    .prepare(
      `
    SELECT id FROM layers WHERE manuscript_id=? AND is_default=1 AND deleted_at IS NULL
  `,
    )
    .get(layer.manuscriptId) as { id: string } | undefined;
  const active = db
    .prepare(
      `
    SELECT id,name_json,tier_type,modality,parent_id FROM layers
    WHERE manuscript_id=? AND deleted_at IS NULL ORDER BY id
  `,
    )
    .all(layer.manuscriptId);
  const content = db
    .prepare(
      `
    SELECT id, parent_unit_id, start_ms, end_ms
    FROM units WHERE layer_id = ? OR id IN (SELECT unit_id FROM unit_texts WHERE layer_id=? AND ${unitTextPayloadSql()})
    OR id IN (SELECT unit_id FROM unit_text_drafts WHERE layer_id=?) ORDER BY id
  `,
    )
    .all(id, id, id);
  const pointCount = (
    db.prepare('SELECT COUNT(*) AS n FROM points WHERE layer_id=?').get(id) as { n: number }
  ).n;
  const revision = db.prepare('SELECT metadata_revision FROM project').get();
  const metadata = { ...layer, ...extra, isDefault: extra.isDefault === 1 };
  return {
    metadata,
    members,
    languageUses: (
      db
        .prepare(
          `SELECT language_id AS languageId FROM unit_text_language_ranges WHERE layer_id=? AND language_id IS NOT NULL
      UNION SELECT language_id FROM unit_text_language_evidence WHERE layer_id=?`,
        )
        .all(id, id) as { languageId: string }[]
    ).map((r) => r.languageId),
    languageUseLocations: db
      .prepare(
        `WITH uses AS (
        SELECT language_id AS languageId,id AS rangeId FROM unit_text_language_ranges
          WHERE layer_id=? AND language_id IS NOT NULL
        UNION SELECT language_id,range_id FROM unit_text_language_evidence WHERE layer_id=?
      ), ranked AS (
        SELECT uses.languageId,r.text_id AS textId,t.unit_id AS unitId,r.start_utf16 AS start,
          r.end_utf16 AS end,r.state,
          row_number() OVER(PARTITION BY uses.languageId ORDER BY t.unit_id,r.start_utf16,r.id) AS position
        FROM uses JOIN unit_text_language_ranges r ON r.id=uses.rangeId JOIN unit_texts t ON t.id=r.text_id
      ) SELECT ranked.languageId,ranked.unitId,t.body,ranked.start,ranked.end,ranked.state
        FROM ranked JOIN unit_texts t ON t.id=ranked.textId WHERE ranked.position=1 ORDER BY ranked.languageId`,
      )
      .all(id, id) as {
      languageId: string;
      unitId: string;
      body: string;
      start: number;
      end: number;
      state: string;
    }[],
    availableLayers: listLayers(db, layer.manuscriptId),
    hosts: links.filter((row) => row.layerId === id),
    used: content.length + pointCount,
    varieties: varieties.map(({ dialects_json, vernaculars_json, ...row }) => ({
      ...row,
      dialects: JSON.parse(dialects_json) as string[],
      vernaculars: JSON.parse(vernaculars_json) as string[],
    })),
    baseline: editDigest('layerMetadata', {
      metadata,
      links,
      members,
      varieties,
      revision,
      active,
      content,
      pointCount,
      currentDefault,
    }),
  };
}

export function previewLayerMetadata(db: Db, id: string, patch: LayerMetadataPatch) {
  const read = readLayerMetadata(db, id);
  const previous = read.metadata;
  const parentId = patch.parentId === undefined ? previous.parentId : patch.parentId;
  const tierType = patch.tierType ?? previous.tierType;
  const modality = patch.modality ?? previous.modality;
  if (parentId !== null) {
    const parent = db
      .prepare('SELECT 1 FROM layers WHERE id=? AND manuscript_id=? AND deleted_at IS NULL')
      .get(parentId, previous.manuscriptId);
    if (parent === undefined || parentId === id || descendantIds(db, id, true).includes(parentId))
      throw new Error('invalid parent layer');
  }
  if (tierType === 'time-aligned' && parentId !== null)
    throw new Error('aligned layer cannot have a parent');
  if ((tierType === 'time-subdivision' || tierType === 'symbolic-subdivision') && parentId === null)
    throw new Error('dependent layer needs a parent');
  const changesCarrier = (modality === 'audio') !== (previous.modality === 'audio');
  const changesStructure =
    parentId !== previous.parentId || tierType !== previous.tierType || changesCarrier;
  const hostCount = patch.hosts?.length ?? read.hosts.length;
  const hostChildren =
    read.availableLayers.some((candidate) => candidate.parentId === id) ||
    listLayerLinks(db, previous.manuscriptId).some((link) => link.hostLayerId === id);
  const invalidStructure =
    (hostCount > 0 && tierType !== 'symbolic-association') ||
    (hostCount === 0 && read.hosts.length > 0 && previous.contentType === 'translation') ||
    (previous.contentType === 'point' && modality !== previous.modality) ||
    (hostChildren && (tierType !== previous.tierType || changesCarrier)) ||
    ((patch.isDefault ?? previous.isDefault) &&
      (parentId !== null ||
        hostCount > 0 ||
        tierType !== 'time-aligned' ||
        modality === 'audio' ||
        previous.contentType !== 'transcription'));
  const impact =
    patch.hosts === undefined
      ? undefined
      : patch.hosts.length === 0
        ? previewClearLayerHosts(db, id)
        : previewLayerHosts(db, hostInput(id, patch.hosts), tierType);
  const cannotDetach =
    patch.hosts?.length === 0 &&
    read.hosts.length > 0 &&
    (tierType !== 'time-aligned' || previous.contentType !== 'transcription');
  const hosts = read.hosts.map(({ hostLayerId, linkType, isPreferred }) => ({
    hostLayerId,
    linkType,
    preferred: isPreferred,
  }));
  return {
    baseline: read.baseline,
    before: {
      parentId: previous.parentId,
      tierType: previous.tierType,
      modality: previous.modality,
      hosts,
    },
    after: {
      parentId,
      tierType,
      modality,
      hosts: patch.hosts ?? hosts,
    },
    used: read.used,
    removedHosts: impact?.removed ?? [],
    blocked:
      invalidStructure ||
      cannotDetach ||
      (changesStructure && read.used > 0) ||
      impact?.blocked === true,
  };
}

function hostInput(id: string, hosts: LayerHostInput[]) {
  const preferred = hosts.filter((row) => row.preferred === true);
  if (preferred.length !== 1) throw new Error('choose one preferred host');
  return {
    layerId: id,
    hostLayerIds: hosts.map((row) => row.hostLayerId),
    preferredHostLayerId: preferred[0]!.hostLayerId,
    linkType: 'free' as LayerLinkType,
    linkTypes: Object.fromEntries(hosts.map((row) => [row.hostLayerId, row.linkType])),
  };
}

export function updateLayerMetadata(db: Db, input: LayerMetadataUpdate) {
  const { id, patch } = input;
  const view = readLayerMetadata(db, id);
  const before = view.metadata;
  if (view.baseline !== input.baseline) throw new Error('layer metadata base changed');
  const preview = previewLayerMetadata(db, id, patch);
  if (preview.blocked) throw new Error('layer structure still has content');
  if (Object.keys(patch).length === 0) return view;
  const languageId = patch.languageId === undefined ? before.languageId : patch.languageId;
  if (
    languageId !== null &&
    !(patch.languages ?? view.members).some((member) => member.languageId === languageId)
  )
    throw new Error('default language is not a layer member');
  if (
    languageId !== before.languageId &&
    ((before.dialect !== null && !Object.hasOwn(patch, 'dialect')) ||
      (before.vernacular !== null && !Object.hasOwn(patch, 'vernacular')))
  )
    throw new Error('reselect layer language varieties');
  const dialect = patch.dialect === undefined ? before.dialect : patch.dialect;
  const vernacular = patch.vernacular === undefined ? before.vernacular : patch.vernacular;
  const modality = patch.modality ?? before.modality;
  const tierType = patch.tierType ?? before.tierType;
  const parentId = patch.parentId === undefined ? before.parentId : patch.parentId;
  const isDefault = patch.isDefault ?? before.isDefault;
  if (isDefault && patch.isDefault === true) {
    db.prepare(
      'UPDATE layers SET is_default=0 WHERE manuscript_id=? AND id<>? AND deleted_at IS NULL AND is_default=1',
    ).run(before.manuscriptId, id);
  }
  db.prepare(
    `
    UPDATE layers SET language_id=?,modality=?,tier_type=?,parent_id=?,is_default=?,
      dialect=?,vernacular=?,variety_role=?,updated_at=? WHERE id=?
  `,
  ).run(
    languageId,
    modality,
    tierType,
    parentId,
    isDefault ? 1 : 0,
    dialect,
    vernacular,
    dialect === null && vernacular === null
      ? null
      : patch.varietyRole === undefined
        ? before.varietyRole
        : patch.varietyRole,
    new Date().toISOString(),
    id,
  );
  for (const key of ['bridgeId', 'participantLabel', 'dataCategory', 'delimiter'] as const) {
    if (Object.hasOwn(patch, key))
      db.prepare(`UPDATE layers SET ${fields[key]}=? WHERE id=?`).run(patch[key], id);
  }
  if (patch.languages !== undefined)
    replaceLayerLanguageMembers(db, id, languageId, patch.languages);
  if (patch.orthographyId !== undefined)
    setDefaultLayerOrthography(db, { id, languageId }, patch.orthographyId);
  if (patch.name !== undefined) renameLayer(db, { id, name: { ...before.name, ...patch.name } });
  if (patch.hosts !== undefined && patch.hosts.length > 0)
    setLayerHosts(db, hostInput(id, patch.hosts));
  else if (patch.hosts?.length === 0 && view.hosts.length > 0)
    clearLayerHosts(db, { layerId: id, sortOrder: before.sortOrder });
  const after = readLayerMetadata(db, id);
  assertLayerBridgeOrthography(db, id, after.metadata.orthographyId);
  assertLayerVarietyReferences(db);
  return after;
}

export type LayerMetadataView = ReturnType<typeof readLayerMetadata>;
