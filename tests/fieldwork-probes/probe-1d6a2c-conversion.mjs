// Candidate only. All tables and generated rows are in disposable databases.
import { createHash, randomUUID } from 'node:crypto';
import {
  graphemeBoundaries,
  projectTextLanguages,
  validateLanguageRanges,
} from '../src/db/desktop/textLanguageRanges';
import {
  readTextLanguageRangesBatch,
  writeTextLanguageRanges,
} from '../src/db/desktop/textLanguageWrite';
import { canonicalJson } from '../src/db/desktop/customFieldValidation';
import { createLayer } from '../src/db/desktop/layers';
import { createUnit } from '../src/db/desktop/units';
import { withEditReceipt } from '../src/db/desktop/editReceipts';
import { withHistoryTransaction, rememberHistoryFrame } from '../src/db/desktop/sessionHistory';
import { rejectPendingSourceEdit } from '../src/db/desktop/sourceAlignmentGuard';
const digest = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const valid = (x) => typeof x === 'string' && x.isWellFormed() && !x.includes('\0');
export function compile(mappings, form = null) {
  if (
    !Array.isArray(mappings) ||
    !mappings.length ||
    ![null, 'NFC', 'NFD', 'NFKC', 'NFKD'].includes(form)
  )
    throw Error('rules');
  const keys = new Map();
  for (const mapping of mappings) {
    if (!mapping || Object.keys(mapping).sort().join() !== 'from,to') throw Error('rule fields');
    const { from, to } = mapping;
    if (!valid(from) || !from || !valid(to)) throw Error('rule text');
    const key = from.normalize('NFC');
    if (keys.has(key) && keys.get(key) !== to) throw Error('ambiguous');
    keys.set(key, to);
  }
  const order = [...keys.keys()].sort((a, b) => b.length - a.length);
  return (text) => {
    const edges = [...graphemeBoundaries(text)].sort((a, b) => a - b);
    let nfc = '',
      out = '';
    const original = new Map([[0, 0]]);
    for (let i = 1; i < edges.length; i++) {
      nfc += text.slice(edges[i - 1], edges[i]).normalize('NFC');
      original.set(nfc.length, edges[i]);
    }
    const unmatched = [];
    let at = 0;
    for (const end of original.keys()) {
      if (end <= at) continue;
      const key = order.find((k) => nfc.startsWith(k, at) && original.has(at + k.length));
      if (key) {
        out += keys.get(key);
        at += key.length;
      } else {
        unmatched.push([original.get(at), original.get(end)]);
        out += text.slice(original.get(at), original.get(end));
        at = end;
      }
    }
    return { body: form ? out.normalize(form) : out, unmatched };
  };
}
export function convert(text, ranges, defaultId, members, plans) {
  if (!valid(text)) throw Error('text');
  validateLanguageRanges(text, ranges, members);
  const input = graphemeBoundaries(text);
  let body = '';
  const output = [],
    unmatched = [],
    cuts = [];
  for (const r of projectTextLanguages(text, ranges, defaultId)) {
    if (r.state === 'pending') throw Error('pending');
    if (!input.has(r.start) || !input.has(r.end)) throw Error('input boundary');
    const part = text.slice(r.start, r.end);
    const result = plans.get(r.languageId)?.(part) ?? { body: part, unmatched: [] };
    if (!result.body) throw Error('empty range');
    for (const [a, b] of result.unmatched) unmatched.push([a + r.start, b + r.start]);
    const start = body.length;
    body += result.body;
    cuts.push(body.length);
    if (r.state === 'confirmed')
      output.push({
        start,
        end: body.length,
        languageId: r.languageId,
        state: 'confirmed',
        reason: null,
        evidence: [],
      });
  }
  const boundaries = graphemeBoundaries(body);
  if (cuts.some((x) => !boundaries.has(x))) throw Error('output boundary');
  return { body, output, unmatched };
}
function rulesFor(b, dst) {
  if (
    b.engine !== 'table-map' ||
    !['draft', 'active', 'deprecated'].includes(b.status) ||
    b.is_reversible !== 0 ||
    b.sample_input !== null ||
    b.sample_output !== null
  )
    throw Error('unsupported bridge');
  const rules = JSON.parse(b.rules_json),
    samples = JSON.parse(b.sample_cases_json);
  if (
    Object.keys(rules).join() !== 'mappings' ||
    !Array.isArray(rules.mappings) ||
    !Array.isArray(samples)
  )
    throw Error('unsupported rules');
  const run =
    rules.mappings.length || b.status === 'active'
      ? compile(rules.mappings, JSON.parse(dst.normalization_json).form)
      : null;
  for (const sample of samples) {
    if (
      !sample ||
      Object.keys(sample).sort().join() !== 'expectedOutput,input' ||
      !valid(sample.input) ||
      !valid(sample.expectedOutput)
    )
      throw Error('sample');
    if (b.status === 'active' && run(sample.input).body !== sample.expectedOutput)
      throw Error('sample');
  }
  return run;
}
export function checkBridges(db) {
  const get = db.prepare('SELECT * FROM orthographies WHERE id=?');
  for (const b of db.prepare('SELECT * FROM orthography_bridges').all()) {
    const src = get.get(b.source_orthography_id),
      dst = get.get(b.target_orthography_id);
    if (!src || !dst || src.id === dst.id || src.language_id !== dst.language_id)
      throw Error('direction');
    rulesFor(b, dst);
  }
  if (
    db
      .prepare(
        "SELECT 1 FROM layers l JOIN orthography_bridges b ON b.id=l.bridge_id WHERE b.status IS NOT 'active'",
      )
      .get()
  )
    throw Error('preselected');
}
export function saveBridge(db, id, expected, patch) {
  return db.transaction(() => {
    const prior = db.prepare('SELECT * FROM orthography_bridges WHERE id=?').get(id);
    if (!prior || !Number.isSafeInteger(expected) || prior.revision !== expected)
      throw Error('stale bridge');
    const keys = Object.keys(patch);
    if (
      keys.some(
        (k) =>
          !['status', 'rules_json', 'sample_cases_json'].includes(k) ||
          typeof patch[k] !== 'string',
      )
    )
      throw Error('bridge field');
    if (
      keys.every((k) =>
        k === 'status'
          ? prior[k] === patch[k]
          : canonicalJson(JSON.parse(prior[k])) === canonicalJson(JSON.parse(patch[k])),
      )
    )
      return expected;
    db.prepare(
      'UPDATE orthography_bridges SET ' +
        keys.map((k) => k + '=?').join(',') +
        ',revision=revision+1 WHERE id=? AND revision=?',
    ).run(...keys.map((k) => patch[k]), id, expected);
    checkBridges(db);
    return expected + 1;
  })();
}
function plan(db, languageId, bridgeId, member) {
  const b = db.prepare('SELECT * FROM orthography_bridges WHERE id=?').get(bridgeId);
  if (
    !b ||
    b.engine !== 'table-map' ||
    b.status !== 'active' ||
    !member?.orthography_id ||
    member.orthography_id !== b.source_orthography_id ||
    b.source_orthography_id === b.target_orthography_id
  )
    throw Error('bridge');
  const scheme = (id) =>
    db.prepare('SELECT * FROM orthographies WHERE id=? AND language_id=?').get(id, languageId);
  const src = scheme(b.source_orthography_id),
    dst = scheme(b.target_orthography_id);
  if (!src || !dst) throw Error('direction');
  const run = rulesFor(b, dst);
  return {
    run,
    record: {
      languageId,
      from: src.id,
      to: dst.id,
      bridge: b.id,
      revision: b.revision,
      sourceRevision: src.revision,
      targetRevision: dst.revision,
      rules: digest(b),
      target: digest(dst),
    },
  };
}
export function preview(db, request) {
  const { source, choices, key } = request;
  if (Object.keys(request).sort().join() !== 'choices,key,source' || !valid(key) || !key.trim())
    throw Error('request');
  const l = db
    .prepare(
      "SELECT * FROM layers WHERE id=? AND tier_type='time-aligned' AND content_type='transcription' AND modality='text' AND deleted_at IS NULL AND parent_id IS NULL",
    )
    .get(source);
  if (!l) throw Error('unsupported layer');
  rejectPendingSourceEdit(db, l.manuscript_id);
  const doc = db
    .prepare('SELECT * FROM manuscripts WHERE id=? AND deleted_at IS NULL')
    .get(l.manuscript_id);
  if (!doc) throw Error('document');
  if (db.prepare('SELECT 1 FROM layers WHERE manuscript_id=? AND key=?').get(doc.id, key))
    throw Error('layer key');
  if (
    db
      .prepare(
        'SELECT 1 FROM unit_text_drafts WHERE layer_id=? UNION ALL SELECT 1 FROM unit_time_drafts d JOIN units u ON u.id=d.unit_id WHERE u.layer_id=?',
      )
      .get(source, source)
  )
    throw Error('draft');
  if (
    db
      .prepare(
        "SELECT 1 FROM custom_field_definitions WHERE required=1 AND target_type IN ('unit','layer')",
      )
      .get()
  )
    throw Error('required field');
  const members = db
    .prepare('SELECT * FROM layer_languages WHERE layer_id=? ORDER BY sort_order')
    .all(source);
  const plans = new Map(),
    directions = [];
  for (const [languageId, id] of choices) {
    if (plans.has(languageId)) throw Error('duplicate direction');
    const { run, record } = plan(
      db,
      languageId,
      id,
      members.find((m) => m.language_id === languageId),
    );
    plans.set(languageId, run);
    directions.push(record);
  }
  if (!plans.size) throw Error('no selection');
  const units = db
    .prepare(
      `SELECT u.*,t.id textId,t.body FROM units u LEFT JOIN unit_texts t ON t.unit_id=u.id AND t.layer_id=u.layer_id AND t.role='transcription' WHERE u.layer_id=? ORDER BY u.sort_order`,
    )
    .all(source);
  if (!units.length) throw Error('no units');
  const ranges = readTextLanguageRangesBatch(db, units.map((u) => u.textId).filter(Boolean));
  const ids = new Set(members.map((m) => m.language_id));
  const blocked = [],
    rows = [];
  for (const u of units) {
    try {
      if (u.source_range_review_required || u.parent_unit_id) throw Error('unresolved source');
      rows.push({
        ...convert(u.body ?? '', ranges.get(u.textId) ?? [], l.language_id, ids, plans),
        unit: u,
      });
    } catch (e) {
      blocked.push({ id: u.id, reason: e.message });
    }
  }
  if (
    !blocked.length &&
    !units.some((u) =>
      projectTextLanguages(u.body ?? '', ranges.get(u.textId) ?? [], l.language_id).some((r) =>
        plans.has(r.languageId),
      ),
    )
  )
    throw Error('no selected text');
  const sourceHash = digest([doc, l, members, units, [...ranges]]);
  return {
    doc: doc.id,
    layer: l,
    rows,
    blocked,
    directions,
    sourceHash,
    members,
    ticket: digest([request, sourceHash, directions, rows, blocked]),
  };
}

export function validateSource(raw) {
  const x = JSON.parse(raw);
  const hex = (v) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
  const id = (v) => valid(v) && v.trim().length > 0;
  if (
    !x ||
    Object.keys(x).sort().join() !== 'at,directions,source,sourceHash,version' ||
    x.version !== 1 ||
    !id(x.source) ||
    !hex(x.sourceHash) ||
    new Date(x.at).toISOString() !== x.at ||
    !Array.isArray(x.directions) ||
    !x.directions.length ||
    new Set(x.directions.map((d) => d.languageId)).size !== x.directions.length
  )
    throw Error('invalid source');
  for (const d of x.directions)
    if (
      Object.keys(d).sort().join() !==
        'bridge,from,languageId,revision,rules,sourceRevision,target,targetRevision,to' ||
      ![d.languageId, d.from, d.to, d.bridge].every(id) ||
      d.from === d.to ||
      ![d.revision, d.sourceRevision, d.targetRevision].every(
        (n) => Number.isSafeInteger(n) && n >= 0,
      ) ||
      !hex(d.rules) ||
      !hex(d.target)
    )
      throw Error('invalid direction');
}
const tables = ['layers', 'layer_languages', 'units', 'unit_texts', 'unit_text_language_ranges'];
function snapshot(db, id) {
  return tables.map((table) =>
    db
      .prepare(
        'SELECT * FROM ' +
          table +
          ' WHERE ' +
          (table === 'layers' ? 'id' : 'layer_id') +
          '=? ORDER BY rowid',
      )
      .all(id),
  );
}
export function replay(db, { undo: { id, rows } }, redo) {
  const layer = rows[0][0];
  rejectPendingSourceEdit(db, layer.manuscript_id);
  if (
    !db
      .prepare('SELECT 1 FROM manuscripts WHERE id=? AND deleted_at IS NULL')
      .get(layer.manuscript_id)
  )
    throw Error('conversion is stale');
  if (!redo) {
    if (digest(snapshot(db, id)) !== digest(rows)) throw Error('conversion is stale');
    const referenced = db
      .prepare(
        `WITH u AS (SELECT id FROM units WHERE layer_id=@id),
 t AS (SELECT id FROM unit_texts WHERE layer_id=@id)
 SELECT 1 FROM notes WHERE layer_id=@id OR unit_id IN u OR unit_text_id IN t
 UNION ALL SELECT 1 FROM custom_field_values WHERE (target_type='layer' AND target_id=@id) OR (target_type='unit' AND target_id IN u)
 UNION ALL SELECT 1 FROM (
 SELECT v.value_json AS payload FROM custom_field_values v JOIN custom_field_definitions d ON v.definition_id=d.id WHERE d.field_type='ref'
 UNION ALL SELECT default_value_json FROM custom_field_definitions WHERE field_type='ref' AND default_value_json IS NOT NULL
 ) refs, json_tree(refs.payload) j WHERE j.type='object' AND (
 (json_extract(j.value,'$.targetType')='layer' AND json_extract(j.value,'$.targetId')=@id)
 OR (json_extract(j.value,'$.targetType')='unit' AND json_extract(j.value,'$.targetId') IN u)
 OR json_extract(j.value,'$.unitId') IN u)
 UNION ALL SELECT 1 FROM unit_span_maps WHERE old_id IN u OR new_id IN u
 UNION ALL SELECT 1 FROM units WHERE parent_unit_id IN u
 UNION ALL SELECT 1 FROM layers WHERE parent_id=@id
 UNION ALL SELECT 1 FROM layer_links WHERE host_layer_id=@id OR layer_id=@id
 UNION ALL SELECT 1 FROM unit_text_drafts WHERE layer_id=@id OR unit_id IN u
 UNION ALL SELECT 1 FROM unit_time_drafts WHERE unit_id IN u
 UNION ALL SELECT 1 FROM unit_text_audios WHERE unit_text_id IN t LIMIT 1`,
      )
      .get({ id });
    if (referenced) throw Error('conversion is stale');
    for (const table of [...tables].reverse())
      db.prepare(
        'DELETE FROM ' + table + ' WHERE ' + (table === 'layers' ? 'id' : 'layer_id') + '=?',
      ).run(id);
  } else {
    if (
      db
        .prepare('SELECT 1 FROM layers WHERE id=? OR (manuscript_id=? AND key=?)')
        .get(id, layer.manuscript_id, layer.key) ||
      db
        .prepare(
          "SELECT 1 FROM custom_field_definitions WHERE required=1 AND target_type IN ('unit','layer')",
        )
        .get()
    )
      throw Error('conversion is stale');
    for (const m of rows[1]) {
      if (
        !db
          .prepare('SELECT 1 FROM manuscript_languages WHERE manuscript_id=? AND language_id=?')
          .get(layer.manuscript_id, m.language_id) ||
        (m.orthography_id !== null &&
          !db
            .prepare('SELECT 1 FROM orthographies WHERE id=? AND language_id=?')
            .get(m.orthography_id, m.language_id))
      )
        throw Error('conversion is stale');
    }
    for (const [i, table] of tables.entries())
      for (const row of rows[i]) {
        const keys = Object.keys(row);
        db.prepare(
          'INSERT INTO ' +
            table +
            ' (' +
            keys.join(',') +
            ') VALUES (' +
            keys.map(() => '?').join(',') +
            ')',
        ).run(...Object.values(row));
      }
  }
  return [];
}
export function commit(db, request, ticket, op) {
  if (!op) throw Error('operation');
  return withHistoryTransaction(db, () =>
    withEditReceipt(
      db,
      {
        operationId: op,
        kind: 'conversion',
        payload: { request, ticket },
        manuscriptId: (r) => r.doc,
      },
      () => {
        const p = preview(db, request);
        if (p.blocked.length || p.ticket !== ticket) throw Error('blocked or stale');
        const languages = p.members.map((m) => ({
          languageId: m.language_id,
          orthographyId:
            p.directions.find((d) => d.languageId === m.language_id)?.to ?? m.orthography_id,
        }));
        const { id } = createLayer(db, {
          manuscriptId: p.doc,
          key: request.key,
          name: { und: request.key },
          tierType: 'time-aligned',
          contentType: 'transcription',
          languageId: p.layer.language_id,
          languages,
          sortOrder: db
            .prepare('SELECT max(sort_order)+1 FROM layers WHERE manuscript_id=?')
            .pluck()
            .get(p.doc),
        });
        const source = JSON.stringify({
          version: 1,
          source: p.layer.id,
          sourceHash: p.sourceHash,
          directions: p.directions,
          at: new Date().toISOString(),
        });
        validateSource(source);
        db.prepare('UPDATE layers SET conversion_source_json=?,access_rights=? WHERE id=?').run(
          source,
          p.layer.access_rights,
          id,
        );
        for (const { unit: u, body, output } of p.rows) {
          const created = createUnit(db, {
            layerId: id,
            startMs: u.start_ms,
            endMs: u.end_ms,
            speakerId: u.speaker_id,
            text: body,
          });
          if (output.length) {
            const textId = db
              .prepare('SELECT id FROM unit_texts WHERE unit_id=? AND layer_id=?')
              .pluck()
              .get(created.id, id);
            writeTextLanguageRanges(
              db,
              textId,
              id,
              output.map((r) => ({ ...r, id: randomUUID() })),
            );
          }
        }
        rememberHistoryFrame(
          'session',
          { kind: 'convert', undo: { id, rows: snapshot(db, id) } },
          ['manuscript/' + p.doc],
          { operationId: op },
        );
        return { id, doc: p.doc, count: p.rows.length };
      },
    ),
  );
}
