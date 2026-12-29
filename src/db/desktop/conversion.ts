import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import type {
  ConversionCommit,
  ConversionOptions,
  ConversionInput,
  ConversionPreview,
} from '../../types/orthographyConversion';
import { conversionPageSize, conversionPlan } from './conversionPreview';
import { parseConversionSource } from './conversionSource';
import { assertDefinitionValue, listDefinitions } from './customFields';
import { editDigest } from './editReceipts';
import { createLayer, getLayer } from './layers';
import { readStringMap } from './stringMap';
import { readTextLanguageRangesBatch } from './textLanguageWrite';

type Db = InstanceType<typeof Database>;

function names(db: Db, host: string, target: string) {
  const rows = db
    .prepare(
      `SELECT l.name_json FROM layers l JOIN layer_languages m ON m.layer_id=l.id
 WHERE (l.id=@host OR l.id IN (SELECT layer_id FROM layer_links WHERE host_layer_id=@host))
 AND l.deleted_at IS NULL
 AND l.content_type='transcription' AND l.modality='text' AND m.orthography_id=@target ORDER BY l.sort_order,l.id`,
    )
    .all({ host, target }) as { name_json: string }[];
  return rows.flatMap((r) => Object.values(readStringMap(r.name_json)));
}

export function conversionOptions(db: Db, id: string): ConversionOptions {
  const input = getLayer(db, id);
  if (!input) throw Error('conversion input missing');
  const hosts = db.prepare('SELECT host_layer_id FROM layer_links WHERE layer_id=?').all(id) as {
    host_layer_id: string;
  }[];
  const host =
    input.tierType === 'time-aligned'
      ? input
      : hosts.length === 1
        ? getLayer(db, hosts[0]!.host_layer_id)
        : null;
  if (!host || host.manuscriptId !== input.manuscriptId) throw Error('invalid conversion host');
  const rows = db
    .prepare(
      `SELECT m.language_id,l.name_json,m.orthography_id,o.name_json AS source_name FROM layer_languages m JOIN languages l ON l.id=m.language_id LEFT JOIN orthographies o ON o.id=m.orthography_id WHERE m.layer_id=? ORDER BY m.sort_order`,
    )
    .all(id) as {
    language_id: string;
    name_json: string;
    source_name: string | null;
    orthography_id: string | null;
  }[];
  const members = rows.map((r) => ({
    languageId: r.language_id,
    languageName: readStringMap(r.name_json),
    ...(r.source_name === null ? {} : { sourceName: readStringMap(r.source_name) }),
  }));
  const choices =
    db.prepare(`SELECT a.name_json AS src,b.name_json AS dest,b.id,t.id AS bridge,b.normalization_json AS norm,t.id IS x.bridge_id AS preferred
 FROM orthography_bridges t JOIN orthographies a ON t.source_orthography_id=a.id
 JOIN orthographies b ON t.target_orthography_id=b.id AND b.language_id=a.language_id
 JOIN layers x ON x.id=? WHERE a.id=? AND t.status='active' AND t.engine='table-map' ORDER BY preferred DESC,b.id`);
  const directions = members.flatMap((member, i) => {
    const sourceId = rows[i]!.orthography_id;
    if (sourceId === null) return [];
    const list = choices.all(id, sourceId) as {
      src: string;
      dest: string;
      id: string;
      bridge: string;
      norm: string;
      preferred: number;
    }[];
    return list.map((r) => ({
      ...member,
      sourceId,
      sourceName: readStringMap(r.src),
      targetId: r.id,
      targetName: readStringMap(r.dest),
      bridgeId: r.bridge,
      preferred: r.preferred === 1,
      normalization: JSON.parse(r.norm).form ?? 'none',
      existingNames: names(db, host.id, r.id),
    }));
  });
  const lookup = (key: string) => {
    const result = db.prepare('SELECT name_json FROM orthographies WHERE id=?').get(key) as
      { name_json: string } | undefined;
    return result ? readStringMap(result.name_json) : {};
  };
  const history = input.conversionSource;
  const labels = history
    ? {
        sourceInputName: getLayer(db, history.inputLayerId)?.name ?? {},
        sourceLabels: history.directions.map((d) => ({
          source: lookup(d.sourceId),
          target: lookup(d.targetId),
        })),
      }
    : {};
  return {
    ...labels,
    inputName: input.name,
    hostName: host.name,
    updatedAt: input.updatedAt,
    members,
    directions,
    source: input.conversionSource ?? null,
  };
}

function evaluate(db: Db, input: ConversionInput, detailPage?: number) {
  const plan = conversionPlan(db, input, detailPage);
  const definitions = listDefinitions(db).filter((d) => d.targetType === 'layer' && d.required);
  const invalidFields = definitions
    .filter((d) => {
      if (!Object.hasOwn(input.fieldValues, d.id)) return true;
      try {
        assertDefinitionValue(
          db,
          d,
          d.options.map((o) => o.id),
          input.fieldValues[d.id],
        );
        return false;
      } catch {
        return true;
      }
    })
    .map((d) => d.id);
  for (const id of Object.keys(input.fieldValues))
    if (!definitions.some((d) => d.id === id)) invalidFields.push(id);
  const existingNames = [
    ...new Set(input.targets.flatMap((t) => names(db, plan.hostLayerId, t.targetId))),
  ];
  const conflict =
    input.name.trim() === '' ||
    existingNames.some((n) => n.trim().normalize() === input.name.trim().normalize());
  const blocked = plan.blocked ?? (conflict ? 'name' : null);
  const baseline = editDigest('layer conversion preview', {
    input,
    definitions,
    existingNames,
    // The source digest covers every input row, including its ranges and time.
    // Keep per-grapheme display offsets out of the canonical dependency hash.
    plan: { ...plan, rows: undefined },
  });
  return { plan, baseline, definitions, invalidFields, existingNames, blocked } as const;
}

export function previewConversion(
  db: Db,
  input: ConversionInput,
  requested: number | 'all',
  locateBlocked = false,
): ConversionPreview {
  // CLI validates every row before exposing any counts, then paginates once.
  const all = requested === 'all';
  const { plan, ...summary } = evaluate(db, input, all ? undefined : requested);
  const { hostLayerId, compatibility, hits, unmatched, rows } = plan;
  const index = rows.findIndex((row) => row.blocked !== undefined);
  const page = all
    ? 0
    : locateBlocked && index >= 0
      ? Math.floor(index / conversionPageSize)
      : requested;
  return {
    ...summary,
    directions: plan.directions.map(({ languageId, sourceId, targetId, bridgeId }) => ({
      languageId,
      sourceId,
      targetId,
      bridgeId,
    })),
    page,
    ...(index >= 0 ? { firstBlocked: { index, unitId: rows[index]!.unitId } } : {}),
    hostLayerId,
    compatibility,
    hits,
    unmatched,
    total: rows.length,
    rows: (all ? rows : rows.slice(page * conversionPageSize, (page + 1) * conversionPageSize)).map(
      ({ ranges: _ranges, ...row }) => row,
    ),
  };
}

/** Called inside the receipt transaction. Never trust renderer-supplied output. */
export function generateConversion(db: Db, { baseline, ...input }: ConversionCommit) {
  const checked = evaluate(db, input, -1);
  if (checked.baseline !== baseline || checked.invalidFields.length > 0 || checked.blocked !== null)
    throw Error('conversion preview stale');
  const { plan } = checked;
  const { n } = db
    .prepare('SELECT coalesce(max(sort_order),-1)+1 AS n FROM layers WHERE manuscript_id=?')
    .get(input.manuscriptId) as { n: number };
  const layer = createLayer(
    db,
    {
      manuscriptId: input.manuscriptId,
      key: 'conversion-' + randomUUID(),
      name: { und: input.name },
      tierType: 'symbolic-association',
      contentType: 'transcription',
      languageId: plan.defaultLanguageId,
      languages: plan.bindings,
      hosts: [{ hostLayerId: plan.hostLayerId }],
      fieldValues: input.fieldValues,
      sortOrder: n,
    },
    new Set(plan.bindings.map((member) => member.languageId)),
  );
  const source = JSON.stringify(
    parseConversionSource(
      JSON.stringify({
        version: 1,
        inputLayerId: input.inputLayerId,
        inputDigest: plan.sourceDigest,
        generatedAt: layer.createdAt,
        directions: plan.directions,
      }),
    ),
  );
  db.prepare('UPDATE layers SET conversion_source_json=? WHERE id=?').run(source, layer.id);
  const insert = db.prepare(
    "INSERT INTO unit_texts(id,unit_id,layer_id,role,body,updated_at) VALUES(?,?,?,'transcription',?,?)",
  );
  const range = db.prepare(
    "INSERT INTO unit_text_language_ranges(id,text_id,layer_id,start_utf16,end_utf16,state,language_id) VALUES(?,?,?,?,?,'confirmed',?)",
  );
  const expected = new Map(plan.rows.map((row) => [row.unitId, row]));
  for (const row of plan.rows) {
    const textId = randomUUID();
    insert.run(textId, row.unitId, layer.id, row.after, layer.createdAt);
    for (const r of row.ranges)
      range.run(randomUUID(), textId, layer.id, r.start, r.end, r.languageId);
  }
  const saved = db
    .prepare('SELECT id,unit_id,body FROM unit_texts WHERE layer_id=?')
    .all(layer.id) as { id: string; unit_id: string; body: string }[];
  const ranges = readTextLanguageRangesBatch(
    db,
    saved.map((t) => t.id),
  );
  if (
    saved.length !== plan.rows.length ||
    db
      .prepare(
        'SELECT 1 FROM layers WHERE id=? AND conversion_source_json=? AND bridge_id IS NULL AND is_default=0',
      )
      .get(layer.id, source) === undefined
  )
    throw Error('conversion readback failed');
  for (const t of saved) {
    const row = expected.get(t.unit_id);
    const actual = ranges.get(t.id) ?? [];
    if (
      !row ||
      t.body !== row.after ||
      actual.length !== row.ranges.length ||
      actual.some((r, i) => {
        const wanted = row.ranges[i]!;
        return (
          r.state !== 'confirmed' ||
          r.languageId !== wanted.languageId ||
          r.start !== wanted.start ||
          r.end !== wanted.end
        );
      })
    )
      throw Error('conversion text readback failed');
  }
  return layer.id;
}
