// Candidate-only contracts. Caller owns two disposable databases, never a user project.
import assert from 'node:assert/strict';

export function validate(db) {
  assert.deepEqual(db.pragma('foreign_key_check'), []);
  const invalid = db
    .prepare(
      `
    SELECT 'role' FROM project p WHERE NOT EXISTS(SELECT 1 FROM project_languages m WHERE m.project_id=p.id AND role='object')
      OR NOT EXISTS(SELECT 1 FROM project_languages m WHERE m.project_id=p.id AND role='working')
    UNION ALL SELECT 'role' FROM manuscripts d WHERE NOT EXISTS(SELECT 1 FROM manuscript_languages m WHERE m.manuscript_id=d.id AND role='object')
      OR NOT EXISTS(SELECT 1 FROM manuscript_languages m WHERE m.manuscript_id=d.id AND role='working')
    UNION ALL SELECT 'role' FROM languages l WHERE NOT EXISTS
      (SELECT 1 FROM project_languages p WHERE p.language_id=l.id)
    UNION ALL SELECT 'role' FROM manuscript_languages m WHERE NOT EXISTS
      (SELECT 1 FROM project_languages p WHERE p.language_id=m.language_id AND p.role=m.role)
    UNION ALL SELECT 'membership' FROM layer_languages ll JOIN layers l ON l.id=ll.layer_id
      WHERE NOT EXISTS (SELECT 1 FROM manuscript_languages m WHERE m.manuscript_id=l.manuscript_id AND m.language_id=ll.language_id)
    UNION ALL SELECT 'bridge' FROM layers l JOIN orthography_bridges b ON b.id=l.bridge_id
      LEFT JOIN layer_languages ll ON ll.layer_id=l.id AND ll.language_id=l.language_id
      JOIN orthographies t ON t.id=b.target_orthography_id
      WHERE COALESCE(b.status,'active')!='active' OR b.source_orthography_id IS NOT ll.orthography_id
        OR b.source_orthography_id=b.target_orthography_id OR t.language_id IS NOT l.language_id
  `,
    )
    .pluck()
    .get();
  if (invalid) throw Error(invalid);
}

function atomic(db, write) {
  db.transaction(() => {
    write();
    validate(db);
  })();
}

// Only the fixture's reference paths. No production package or file I/O.
function selectRows(db, doc) {
  const rows = (table) => db.prepare('SELECT * FROM ' + table).all();
  const out = {
    project: rows('project'),
    manuscripts: rows('manuscripts').filter((m) => m.id === doc),
  };
  assert.equal(out.manuscripts.length, 1);
  out.layers = rows('layers').filter((l) => l.manuscript_id === doc);
  out.layer_languages = rows('layer_languages').filter((x) =>
    out.layers.some((l) => l.id === x.layer_id),
  );
  out.manuscript_languages = rows('manuscript_languages').filter((x) => x.manuscript_id === doc);
  out.project_assets = rows('project_assets').filter((x) => x.id === out.manuscripts[0].asset_id);
  out.media = rows('media').filter((x) => out.project_assets.some((a) => a.media_id === x.id));
  out.fieldwork_asset_languages = rows('fieldwork_asset_languages').filter((x) =>
    out.project_assets.some((a) => a.id === x.asset_id),
  );
  const bindings = [
    ...out.layer_languages,
    ...out.manuscript_languages,
    ...out.fieldwork_asset_languages,
  ];
  const ids = new Set(bindings.map((x) => x.language_id));
  const languages = rows('languages');
  for (const id of ids) {
    const node = languages.find((x) => x.id === id);
    if (!node) throw Error('missing node');
    if (node.parent_id) ids.add(node.parent_id);
  }
  out.languages = languages.filter((x) => ids.has(x.id));
  for (const table of [
    'project_languages',
    'language_display_names',
    'language_aliases',
    'language_catalog_history',
  ])
    out[table] = rows(table).filter((x) => ids.has(x.language_id));
  out.orthography_bridges = rows('orthography_bridges').filter((x) =>
    out.layers.some((l) => l.bridge_id === x.id),
  );
  const schemes = new Set([...bindings, ...out.project_languages].map((x) => x.orthography_id));
  for (const b of out.orthography_bridges) {
    schemes.add(b.source_orthography_id);
    schemes.add(b.target_orthography_id);
  }
  out.orthographies = rows('orthographies').filter((x) => schemes.has(x.id));
  return out;
}

function restore(db, rows) {
  atomic(db, () => {
    db.pragma('defer_foreign_keys=ON');
    const { media, project_assets, ...rest } = rows;
    for (const [table, records] of Object.entries({ media, project_assets, ...rest })) {
      const keys = db.pragma('table_info(' + table + ')').map((c) => c.name);
      const stmt = db.prepare(
        'INSERT INTO ' + table + ' VALUES(' + keys.map(() => '?').join(',') + ')',
      );
      for (const record of records) {
        assert.deepEqual(Object.keys(record), keys);
        if (table === 'languages')
          for (const key of ['speaker_count_year', 'endangerment_assessment_year'])
            if (record[key] !== null && !Number.isInteger(record[key])) throw Error('year type');
        stmt.run(...keys.map((k) => record[k]));
      }
    }
  });
}

// A dry run produces ID decisions only. It never merges files or writes the target.
function mapNodes(nodes, target, choices) {
  const result = new Map();
  if (new Set(nodes.map((n) => n.id)).size !== nodes.length) throw Error('duplicate source');
  for (const n of nodes) {
    const match = target.find((t) => n.glottocode && t.glottocode === n.glottocode);
    const choice = choices[n.id];
    if (match) {
      if (!choice) throw Error('unresolved');
      if (choice.action === 'cancel') return null;
      if (choice.target !== match.id || choice.revision !== match.catalog_revision)
        throw Error('stale');
      if (choice.action === 'reuse') {
        result.set(n.id, match);
        continue;
      }
      if (choice.action !== 'clear') throw Error('invalid');
    } else if (choice) throw Error('stale');
    result.set(n.id, { ...n, id: 'draft:' + n.id, glottocode: match ? null : n.glottocode });
  }
  if (new Set([...result.values()].map((n) => n.id)).size !== nodes.length)
    throw Error('collision');
  for (const n of nodes) {
    const dest = result.get(n.id);
    if (target.includes(dest) || !n.parent_id) continue;
    if (!result.has(n.parent_id)) throw Error('unresolved parent');
    dest.parent_id = result.get(n.parent_id).id;
  }
  return result;
}

export function checkContracts(Database, db, ddl, path) {
  db.exec(`UPDATE project_assets SET media_qualification_status='ready' WHERE id='x';
    UPDATE manuscripts SET asset_id='x' WHERE id='doc';
    UPDATE languages SET parent_id='b' WHERE id='c';
    INSERT INTO language_aliases(id,language_id,alias,normalized_alias,alias_type,created_at,updated_at,source_type)
    VALUES('keep','b','ancestor','ancestor','display','t','t','user-custom'),('omit','child','private','private','display','t','t','user-custom');
    INSERT INTO orthographies(id,language_id,name_json,created_at,updated_at) VALUES('unused','c','{"und":"unused"}','t','t');
    INSERT INTO manuscripts(id,title_json,created_at,updated_at) VALUES('other','{"und":"other"}','t','t');
    INSERT INTO manuscript_languages VALUES('other','working','child',NULL,0),('other','object','b',NULL,0);`);
  validate(db);
  db.exec(
    "INSERT INTO fieldwork_metadata(id,manuscript_id,location_text) VALUES('site','doc','site A')",
  );
  assert.equal(
    db.prepare("SELECT metadata_revision FROM manuscripts WHERE id='doc'").pluck().get(),
    1,
  );
  assert.throws(() => db.exec("UPDATE project SET title_json='{}'"), /title is invalid/);
  assert.throws(() => db.exec('UPDATE fieldwork_metadata SET latitude=30'), /CHECK/);
  assert.throws(
    () =>
      atomic(db, () =>
        db.exec(
          "UPDATE manuscripts SET deleted_at='t',retain_until='t' WHERE id='doc';UPDATE fieldwork_metadata SET location_text='bad'",
        ),
      ),
    /deleted/,
  );
  assert.equal(db.prepare('SELECT location_text FROM fieldwork_metadata').pluck().get(), 'site A');
  const candidates = db
    .prepare('SELECT id FROM languages WHERE iso6393=? ORDER BY id')
    .pluck()
    .all('abc');
  assert.deepEqual(candidates, ['a', 'b', 'c', 'child', 'parent']);
  assert.equal(db.prepare('SELECT parent_id FROM languages WHERE id=?').pluck().get('c'), 'b');
  // Explicit creation is distinct from resolving a catalog candidate.
  const create = db.prepare(
    "INSERT INTO languages(id,name_json,iso6393,source_type,created_at,updated_at) VALUES(?,json_object('und',?),?,'user-custom','t','t')",
  );
  atomic(db, () => {
    create.run('distinct', 'Other', 'abc');
    create.run('noCode', 'Other', null);
    db.exec(
      "INSERT INTO project_languages VALUES('p','object','distinct',NULL,3),('p','object','noCode',NULL,4)",
    );
  });
  assert.equal(db.prepare('SELECT count(*) FROM languages WHERE iso6393=?').pluck().get('abc'), 6);
  assert.equal(db.prepare('SELECT iso6393 FROM languages WHERE id=?').pluck().get('noCode'), null);
  assert.throws(() => atomic(db, () => create.run('a', 'duplicate', 'abc')), /UNIQUE/);
  db.exec("INSERT INTO fieldwork_asset_languages VALUES('x','noCode',NULL)");
  const before = () => JSON.stringify(selectRows(db, 'doc'));
  const baseline = before();
  for (const [sql, reason] of [
    ["DELETE FROM project_languages WHERE language_id='noCode'", /role/],
    ["UPDATE orthography_bridges SET status='deprecated'", /bridge/],
    ["DELETE FROM project_languages WHERE language_id='c'", /role/],
    [
      "UPDATE layers SET deleted_at='t',retain_until='t'; UPDATE orthography_bridges SET source_orthography_id='target'",
      /bridge/,
    ],
    [
      "UPDATE manuscript_languages SET language_id='b',orthography_id=NULL WHERE language_id='c'",
      /membership/,
    ],
    ["DELETE FROM project_languages WHERE role='working' AND language_id='a'", /role/],
  ]) {
    assert.throws(() => atomic(db, () => db.exec(sql)), reason);
    assert.equal(before(), baseline);
  }
  atomic(db, () =>
    db.exec(
      "DELETE FROM project_languages WHERE language_id='c'; INSERT INTO project_languages VALUES('p','object','c',NULL,2)",
    ),
  );
  console.log('identity and transaction guards OK');
  const selected = selectRows(db, 'doc');
  assert.deepEqual(selected.languages.map((l) => l.id).sort(), ['a', 'b', 'c', 'noCode']);
  assert.deepEqual(
    selected.language_aliases.map((l) => l.id),
    ['keep'],
  );
  assert.deepEqual(selected.orthographies.map((o) => o.id).sort(), ['o', 'target']);
  assert.equal(selected.manuscripts.length, 1);
  assert.equal(selected.fieldwork_asset_languages.length, 2);
  assert.equal(selected.orthography_bridges.length, 1);
  assert.equal(selected.project_languages.length, 5);
  selected.languages.reverse();
  let copy = new Database(path);
  try {
    copy.exec(ddl);
    for (const [corrupt, reason] of [
      [(r) => (r.languages[0].speaker_count_year = '2024'), /year type/],
      [(r) => (r.orthography_bridges[0].status = 'deprecated'), /bridge/],
      [
        (r) => (r.project_languages = r.project_languages.filter((x) => x.language_id !== 'c')),
        /role/,
      ],
      [(r) => (r.languages[0].dialects_json = '[]'), assert.AssertionError],
      [(r) => (r.languages.find((x) => x.id === 'a').parent_id = 'c'), /cycle/],
    ]) {
      const bad = structuredClone(selected);
      corrupt(bad);
      assert.throws(() => restore(copy, bad), reason);
      assert.equal(copy.prepare('SELECT count(*) FROM project').pluck().get(), 0);
    }
    restore(copy, JSON.parse(JSON.stringify(selected)));
    copy.close();
    copy = new Database(path, { readonly: true });
    validate(copy);
    assert.equal(copy.prepare('SELECT parent_id FROM languages WHERE id=?').pluck().get('c'), 'b');
    assert.equal(copy.prepare('SELECT count(*) FROM languages').pluck().get(), 4);
    assert.equal(
      copy
        .prepare(
          'SELECT language_id FROM fieldwork_asset_languages WHERE orthography_id IS NOT NULL',
        )
        .pluck()
        .get(),
      'c',
    );
    assert.equal(copy.prepare('SELECT bridge_id FROM layers').pluck().get(), 'bridge');
    assert.equal(
      copy
        .prepare("SELECT count(*) FROM fieldwork_asset_languages WHERE language_id='noCode'")
        .pluck()
        .get(),
      1,
    );
    console.log('selected row scope, rejected payloads, close/reopen OK');
  } finally {
    copy.close();
  }
  const target = [
    {
      id: 'existing',
      catalog_revision: 3,
      glottocode: 'abcd1234',
      iso6393: 'abc',
      name_json: 'original',
    },
  ];
  const saved = structuredClone(target);
  const plan = (action, revision = 3) =>
    mapNodes(selected.languages, target, { a: { action, target: 'existing', revision } });
  assert.throws(() => mapNodes(selected.languages, target, {}), /unresolved/);
  assert.equal(plan('cancel'), null);
  assert.throws(() => plan('reuse', 2), /stale/);
  const reuse = plan('reuse');
  assert.equal(reuse.get('a').name_json, 'original');
  assert.equal(reuse.get('b').parent_id, 'existing');
  assert.notEqual(reuse.get('c').id, reuse.get('b').id);
  const clear = plan('clear');
  assert.equal(clear.get('a').glottocode, null);
  assert.equal(clear.get('b').parent_id, clear.get('a').id);
  assert.deepEqual(plan('clear'), clear);
  assert.throws(
    () =>
      mapNodes(
        selected.languages.filter((n) => n.id !== 'b'),
        target,
        { a: { action: 'reuse', target: 'existing', revision: 3 } },
      ),
    /unresolved parent/,
  );
  assert.deepEqual(target, saved);
  console.log('mapping preview only OK');
}
