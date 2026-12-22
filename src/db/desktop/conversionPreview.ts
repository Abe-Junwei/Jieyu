import { createHash } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { ConversionInput, ConversionPreview } from '../../types/orthographyConversion';
import type { ConversionSource } from '../../types/conversionSource';
import { ruleTable } from '../../utils/orthographyTable';
import { getBridge } from './bridgeStore';
import { previewUnit, type ConversionUnit, type ConversionTables } from './conversionPreviewText';
import type { LayerLanguageMember } from './layerLanguages';
import { pendingSourceAlignment } from './sourceAlignmentGuard';
import { readTextLanguageRangesBatch } from './textLanguageWrite';

type Db = InstanceType<typeof Database>;
export const conversionPageSize = 20;
export interface ConversionPlan {
  hostLayerId: string;
  sourceLayerId: string;
  defaultLanguageId: string;
  bindings: LayerLanguageMember[];
  rows: (ReturnType<typeof previewUnit> & { startMs: number | null })[];
  sourceDigest: string;
  directions: ConversionSource['directions'];
  hits: number;
  unmatched: number;
  blocked: ConversionPreview['blocked'];
  compatibility: boolean;
}
function digest(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}
function resolveSource(db: Db, input: ConversionInput) {
  const { manuscriptId, inputLayerId } = input;
  const read = db.prepare(
    `SELECT id,key,name_json,language_id,tier_type,bridge_id,updated_at FROM layers WHERE id=? AND manuscript_id=? AND deleted_at IS NULL AND modality='text' AND content_type='transcription' AND parent_id IS NULL`,
  );
  type Source = { id: string; language_id: string; tier_type: string };
  const layer = read.get(inputLayerId, manuscriptId) as Source | undefined;
  const manuscript = db
    .prepare(
      'SELECT id,generation,lifecycle_generation,metadata_revision,asset_id,updated_at FROM manuscripts WHERE id=? AND deleted_at IS NULL',
    )
    .get(manuscriptId);
  if (!layer || manuscript === undefined || pendingSourceAlignment(db, manuscriptId)) return;
  const links = db.prepare('SELECT * FROM layer_links WHERE layer_id=?').all(inputLayerId) as {
    host_layer_id: string;
    manuscript_id: string;
  }[];
  let host = layer;
  if (layer.tier_type === 'symbolic-association') {
    if (links.length !== 1 || links[0]!.manuscript_id !== manuscriptId) return;
    const parent = read.get(links[0]!.host_layer_id, manuscriptId) as Source | undefined;
    if (
      !parent ||
      db.prepare('SELECT 1 FROM units WHERE layer_id=?').get(inputLayerId) !== undefined
    )
      return;
    host = parent;
  }
  if (
    host.tier_type !== 'time-aligned' ||
    db.prepare('SELECT 1 FROM layer_links WHERE layer_id=?').get(host.id) !== undefined
  )
    return;
  if (
    db
      .prepare(
        `SELECT 1 FROM unit_texts t LEFT JOIN units u ON u.id=t.unit_id WHERE t.layer_id=? AND (u.layer_id IS NOT ? OR t.role!='transcription')`,
      )
      .get(inputLayerId, host.id) !== undefined
  )
    return;
  const members = db
    .prepare(
      'SELECT language_id AS languageId,orthography_id AS orthographyId FROM layer_languages WHERE layer_id=? ORDER BY sort_order,language_id',
    )
    .all(inputLayerId) as LayerLanguageMember[];
  if (!members.some((m) => m.languageId === layer.language_id)) return;
  return { host, layer, links, members, manuscript };
}
function readContent(db: Db, plan: ConversionPlan) {
  const units = db
    .prepare(
      `SELECT u.id AS unitId,u.start_ms AS startMs,u.end_ms,u.sort_order,u.speaker_id,u.skip_processing,u.audience,u.interlocutor_revision,u.updated_at,
 u.source_range_review_required AS review,t.id AS textId,t.updated_at AS textStamp,t.form_revision,COALESCE(t.body,'') AS before,
 EXISTS(SELECT 1 FROM unit_time_drafts WHERE unit_id=u.id) OR EXISTS(SELECT 1 FROM unit_text_drafts WHERE unit_id=u.id AND layer_id=?) AS draft
 FROM units u LEFT JOIN unit_texts t ON t.unit_id=u.id AND t.layer_id=? WHERE u.layer_id=? ORDER BY u.sort_order,u.id`,
    )
    .all(plan.sourceLayerId, plan.sourceLayerId, plan.hostLayerId) as (ConversionUnit & {
    startMs: number | null;
  })[];
  const recipients = db
    .prepare(
      'SELECT unit_id,person_id FROM unit_recipients JOIN units ON units.id=unit_id WHERE layer_id=? ORDER BY unit_id,person_id',
    )
    .all(plan.hostLayerId);
  const ranges = readTextLanguageRangesBatch(
    db,
    units.flatMap((u) => (u.textId === null ? [] : [u.textId])),
  );
  return { units, recipients, ranges };
}

export function conversionPlan(
  db: Db,
  input: ConversionInput,
  detailPage?: number,
): ConversionPlan {
  const plan: ConversionPlan = {
    hostLayerId: '',
    sourceLayerId: input.inputLayerId,
    defaultLanguageId: '',
    bindings: [],
    rows: [],
    sourceDigest: '',
    directions: [],
    hits: 0,
    unmatched: 0,
    blocked: 'source',
    compatibility: false,
  };
  const source = resolveSource(db, input);
  if (!source) return plan;
  plan.hostLayerId = source.host.id;
  plan.defaultLanguageId = source.layer.language_id;
  plan.bindings = source.members.map((m) => ({ ...m }));
  const tables = selectTables(db, input, plan);
  if (!tables) return { ...plan, blocked: 'direction' };
  const { units, recipients, ranges } = readContent(db, plan);
  plan.sourceDigest = digest([source, units, recipients, [...ranges]]);
  const members = new Set(source.members.map((m) => m.languageId));
  plan.blocked = null;
  let blockedPage: number | undefined;
  for (const unit of units) {
    const row = previewUnit(
      unit,
      ranges.get(unit.textId ?? '') ?? [],
      members,
      plan.defaultLanguageId,
      tables,
    );

    plan.rows.push({ ...row, startMs: unit.startMs });
    plan.hits += row.matched.length;
    plan.unmatched += row.unmatched.length;
    plan.blocked ??= row.blocked ?? null;
    // Keep offsets for the requested page and for automatic blocker navigation.
    if (detailPage !== undefined) {
      const page = Math.floor((plan.rows.length - 1) / conversionPageSize);
      if (row.blocked !== undefined) blockedPage ??= page;
      if (
        plan.rows.length % conversionPageSize === 0 &&
        page !== detailPage &&
        page !== blockedPage
      ) {
        for (const item of plan.rows.slice(-conversionPageSize)) {
          item.matched = [];
          item.unmatched = [];
        }
      }
    }
  }
  if (plan.hits === 0 && !plan.rows.some((r) => r.after !== r.before))
    plan.blocked ??= plan.unmatched > 0 ? 'noChange' : 'empty';
  return plan;
}
function selectTables(db: Db, input: ConversionInput, plan: ConversionPlan) {
  const tables: ConversionTables = new Map();
  const readScheme = db.prepare('SELECT * FROM orthographies WHERE id=? AND language_id=?');
  type Scheme = { revision: number; normalization_json: string };
  const active = db.prepare(
    "SELECT id FROM orthography_bridges WHERE source_orthography_id=? AND target_orthography_id=? AND status='active'",
  );
  for (const { languageId, targetId } of input.targets) {
    const binding = plan.bindings.find((m) => m.languageId === languageId);
    if (binding?.orthographyId == null || tables.has(languageId)) return;
    const sourceId = binding.orthographyId;
    const source = readScheme.get(sourceId, languageId) as Scheme | undefined;
    const target = readScheme.get(targetId, languageId) as Scheme | undefined;
    const candidates = active.all(sourceId, targetId) as { id: string }[];
    if (!source || !target || candidates.length !== 1) return;
    const bridge = getBridge(db, candidates[0]!.id);
    if (
      !bridge ||
      bridge.missingRequired.length > 0 ||
      !Number.isSafeInteger(bridge.revision) ||
      bridge.revision < 0
    )
      return;
    const form = JSON.parse(target.normalization_json).form;
    tables.set(languageId, ruleTable(bridge.rules, bridge.sampleCases, form));
    binding.orthographyId = targetId;
    plan.compatibility ||= form === 'NFKC' || form === 'NFKD';
    plan.directions.push({
      languageId,
      sourceId,
      targetId,
      sourceRevision: source.revision,
      targetRevision: target.revision,
      bridgeId: bridge.id,
      bridgeRevision: bridge.revision,
      rulesDigest: digest([bridge.engine, bridge.rules, bridge.sampleCases]),
      configDigest: digest([source, target]),
    });
  }
  return tables.size > 0 ? tables : undefined;
}
