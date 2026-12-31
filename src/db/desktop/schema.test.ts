import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { DESKTOP_PROJECT_SCHEMA_SQL } from './schema';
import { ensureProjectLanguage } from './catalog';

const T = '2026-10-25T00:00:00.000Z';

type SqliteDatabase = InstanceType<typeof Database>;

function open(): SqliteDatabase {
  const db = new Database(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(DESKTOP_PROJECT_SCHEMA_SQL);
  return db;
}

function constraintCode(run: () => void): string {
  try {
    run();
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code: unknown }).code)
        : '';
    if (code.startsWith('SQLITE_CONSTRAINT')) return code;
    throw error;
  }
  return '';
}

function seed(db: SqliteDatabase): void {
  db.prepare(
    'INSERT INTO project (id, title_json, created_at, updated_at) VALUES (?, ?, ?, ?)',
  ).run('p', '{"und":"项目"}', T, T);
  db.prepare(
    'INSERT INTO media (id, relpath, sha256, filename, duration, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run('m1', 'a.wav', 'aa', 'a.wav', 1, T);
  db.prepare(
    'INSERT INTO media (id, relpath, sha256, filename, duration, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run('m2', 'b.wav', 'bb', 'b.wav', 1, T);
  for (const id of ['m1', 'm2'])
    db.prepare(
      "INSERT INTO project_assets(id,media_id,media_qualification_status,display_name,created_at,updated_at) VALUES (?,?,'ready',?,?,?)",
    ).run(id, id, id, T, T);
  db.prepare(
    "INSERT INTO speakers (id, name, created_at, updated_at, code, code_key) VALUES (?, ?, ?, ?, 'sp', 'SP')",
  ).run('sp', 'A', T, T);
  db.prepare(
    'INSERT INTO manuscripts (id, title_json, asset_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
  ).run('ms1', '{"und":"一"}', 'm1', T, T);
  db.prepare(
    'INSERT INTO manuscripts (id, title_json, asset_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
  ).run('ms2', '{"und":"二"}', 'm2', T, T);
}

function layer(
  db: SqliteDatabase,
  id: string,
  manuscriptId: string,
  key: string,
  parentId: string | null = null,
): void {
  const language = ensureProjectLanguage(db, {
    name: { und: 'Synthetic fixture language' },
    sourceType: 'user-custom',
    id: 'fixture-language',
  });
  db.transaction(() => {
    db.prepare(
      `INSERT INTO layers (
      id, manuscript_id, key, name_json, tier_type, content_type, parent_id, sort_order, created_at, updated_at, language_id
    ) VALUES (?, ?, ?, '{"zh":"转写"}', 'time-aligned', 'transcription', ?, 0, ?, ?, ?)`,
    ).run(id, manuscriptId, key, parentId, T, T, language.id);
    db.prepare('INSERT INTO layer_languages (layer_id,language_id,sort_order) VALUES (?,?,0)').run(
      id,
      language.id,
    );
  })();
}

// ADR-0129 E03: nothing stored today is derived from a unit's time span, so a time edit invalidates nothing.
// Every table that points at units and carries time-shaped columns is listed here after review.
const REVIEWED_UNIT_TIME_TABLES: Record<string, string> = {
  unit_time_drafts: 'base_ms is compared with the formal edge on read; a mismatch is a conflict.',
};

function unitTimeTables(db: SqliteDatabase): string[] {
  const tables = (
    db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .all() as { name: string }[]
  ).map((row) => row.name);
  const timeShaped = /(_ms$|time|alignment|acoustic)/i;
  return tables
    .filter((table) => table !== 'units')
    .filter((table) => {
      const columns = (
        db.prepare('SELECT name FROM pragma_table_info(?)').all(table) as { name: string }[]
      ).map((row) => row.name);
      const foreign = db
        .prepare('SELECT "table" AS target FROM pragma_foreign_key_list(?)')
        .all(table) as { target: string }[];
      const pointsAtUnits =
        foreign.some((row) => row.target === 'units') ||
        columns.some((name) => /(^|_)unit_ids?$/.test(name));
      const shaped = timeShaped.test(table) || columns.some((name) => timeShaped.test(name));
      return pointsAtUnits && shaped;
    })
    .sort();
}

describe('desktop project schema', () => {
  it('permits optional fractional participant years without weakening birth or childhood checks', () => {
    const db = open();
    try {
      seed(db);
      db.exec(`
        UPDATE speakers SET school_years=12.5, residence_years=0.5;
        INSERT INTO person_languages(person_id,id,external_label,acquired_age) VALUES('sp','lang','Local',1.5);
      `);
      expect(
        db
          .prepare(
            'SELECT school_years,residence_years,acquired_age FROM speakers JOIN person_languages ON speakers.id=person_languages.person_id',
          )
          .get(),
      ).toEqual({
        school_years: 12.5,
        residence_years: 0.5,
        acquired_age: 1.5,
      });
      for (const assignment of [
        'school_years=-0.5',
        'residence_years=1e999',
        "birth_date='0000'",
        "birth_date='2023-02-29'",
        "birth_date='1987-13'",
        "birth_date='1987-00'",
        "birth_date='1987-6'",
        "birth_date='1987'||char(0)",
        "consent_date='1987-02-30'",
        "consent_date='1987-11-01 00:00'",
        "consent_date='1987-0x'",
      ]) {
        expect(constraintCode(() => db.exec('UPDATE speakers SET ' + assignment))).toBe(
          'SQLITE_CONSTRAINT_CHECK',
        );
      }
      for (const assignment of [
        'acquired_age=-0.5',
        'acquired_age=1e999',
        "acquired_age='bad'",
        'from_childhood=1',
      ]) {
        expect(constraintCode(() => db.exec('UPDATE person_languages SET ' + assignment))).toBe(
          'SQLITE_CONSTRAINT_CHECK',
        );
      }
      db.exec('UPDATE person_languages SET acquired_age=NULL,from_childhood=1');
    } finally {
      db.close();
    }
  });

  it('stores one nullable asset source and no independent manuscript media identity (ADR-0168)', () => {
    const db = open();
    seed(db);
    expect(
      db
        .prepare('PRAGMA table_info(manuscripts)')
        .all()
        .map((row) => (row as { name: string }).name),
    ).toEqual([
      'import_retracted',
      'direct_text',
      'cloud_processing',
      'id',
      'title_json',
      'description',
      'asset_id',
      'export_timeline_mode',
      'tier_roles_json',
      'generation',
      'lifecycle_generation',
      'deleted_at',
      'retain_until',
      'reminder_shown_at',
      'metadata_revision',
      'created_at',
      'updated_at',
    ]);
    expect(db.prepare('PRAGMA foreign_key_list(manuscripts)').all()).toMatchObject([
      { table: 'project_assets', from: 'asset_id', to: 'id' },
    ]);
    expect(
      db
        .prepare('PRAGMA table_info(manuscript_source_alignments)')
        .all()
        .map((row) => (row as { name: string }).name),
    ).toEqual([
      'id',
      'manuscript_id',
      'original_asset_id',
      'offset_ms',
      'revision',
      'created_at',
      'updated_at',
    ]);
    expect(
      db
        .prepare('PRAGMA table_info(units)')
        .all()
        .map((row) => (row as { name: string }).name),
    ).toEqual([
      'interlocutor_revision',
      'audience',
      'id',
      'layer_id',
      'speaker_id',
      'parent_unit_id',
      'start_ms',
      'end_ms',
      'sort_order',
      'skip_processing',
      'confidence',
      'created_at',
      'updated_at',
      'analysis_graph_json',
      'analysis_generation',
      'graph_fingerprint',
      'source_range_review_required',
    ]);
    db.prepare(
      "UPDATE project_assets SET media_qualification_status='unavailable' WHERE id='m2'",
    ).run();
    expect(
      constraintCode(() => db.prepare("UPDATE manuscripts SET asset_id='m2' WHERE id='ms1'").run()),
    ).toBe('SQLITE_CONSTRAINT_TRIGGER');
    expect(db.prepare("SELECT asset_id FROM manuscripts WHERE id='ms1'").get()).toEqual({
      asset_id: 'm1',
    });
    db.close();
  });
  it('lists every unit table with time-shaped columns as reviewed (ADR-0129 E03)', () => {
    const db = open();
    const found = unitTimeTables(db);
    db.close();
    const unreviewed = found.filter((table) => !(table in REVIEWED_UNIT_TIME_TABLES));
    expect(
      unreviewed,
      `These tables point at units and look time-dependent: ${unreviewed.join(', ')}. ` +
        'A unit time edit must now invalidate or flag them. Wire that, then add them to ' +
        'REVIEWED_UNIT_TIME_TABLES with the reason (docs/adr/0129-edit-receipts-and-undo-guard.md, E03).',
    ).toEqual([]);
    expect(found).toEqual(Object.keys(REVIEWED_UNIT_TIME_TABLES).sort());
  });

  it('binds language identity by id and retires textual variety selectors', () => {
    const db = open();
    for (const table of ['languages', 'project_languages', 'layers']) {
      const columns = db.pragma('table_info(' + table + ')') as { name: string }[];
      expect(
        columns.filter((c) =>
          [
            'dialect',
            'vernacular',
            'variety_role',
            'dialects_json',
            'vernaculars_json',
            'genus',
            'latitude',
            'speaker_count_l1',
          ].includes(c.name),
        ),
      ).toEqual([]);
    }
    db.close();
  });

  it('keeps one display setting per language, with a value only in custom mode', () => {
    const db = open();
    try {
      seed(db);
      db.exec(
        "INSERT INTO languages(id,name_json,source_type,created_at,updated_at) VALUES ('shown','{}','user-custom','t','t')",
      );
      const insert = (language: string, mode: string, value: string | null) =>
        constraintCode(() =>
          db
            .prepare(
              'INSERT INTO project_language_display(project_id,language_id,display_mode,custom_value) VALUES (?,?,?,?)',
            )
            .run('p', language, mode, value),
        );
      for (const [mode, value] of [
        ['parent', null],
        ['root', '名称'],
        ['path', ''],
        ['custom', null],
        ['custom', ' '],
      ] as const)
        expect(insert('shown', mode, value)).toBe('SQLITE_CONSTRAINT_CHECK');
      expect(insert('absent', 'root', null)).toBe('SQLITE_CONSTRAINT_FOREIGNKEY');
      expect(insert('shown', 'custom', '名称')).toBe('');
      expect(insert('shown', 'root', null)).toBe('SQLITE_CONSTRAINT_PRIMARYKEY');
      expect(constraintCode(() => db.exec("DELETE FROM languages WHERE id='shown'"))).toBe(
        'SQLITE_CONSTRAINT_FOREIGNKEY',
      );
    } finally {
      db.close();
    }
  });

  it('guards layer defaults, variety bindings and record carriers', () => {
    const db = open();
    try {
      seed(db);
      layer(db, 'l', 'ms1', 'first');
      layer(db, 'other', 'ms1', 'second');
      db.exec(`
        UPDATE layers SET is_default=1 WHERE id='l';
        INSERT INTO units (id,layer_id,sort_order,created_at,updated_at,audience)
          VALUES ('u','l',0,'now','now','everyone');
        INSERT INTO unit_texts (id,unit_id,layer_id,role,body,updated_at,ungrammatical,actual_form)
          VALUES ('t','u','l','transcription','','now',1,'an');
      `);
      expect(db.prepare('SELECT body,ungrammatical,actual_form FROM unit_texts').get()).toEqual({
        body: '',
        ungrammatical: 1,
        actual_form: 'an',
      });
      for (const statement of [
        "UPDATE layers SET is_default=1 WHERE id='other'",
        "UPDATE unit_texts SET ungrammatical=0 WHERE id='t'",
        "UPDATE layers SET modality='mixed' WHERE id='l'",
        "UPDATE unit_texts SET target_form='' WHERE id='t'",
      ]) {
        expect(constraintCode(() => db.exec(statement))).toMatch(/^SQLITE_CONSTRAINT/);
      }
    } finally {
      db.close();
    }
  });

  it('creates the desktop project tables', () => {
    const db = open();
    const names = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all();
    const acceptance = db
      .prepare("SELECT name FROM pragma_table_info('transcription_acceptances') ORDER BY name")
      .all() as { name: string }[];
    db.close();
    expect(acceptance.map((column) => column.name)).toEqual([
      'candidate_id',
      'created_at',
      'id',
      'operation_id',
      'run_id',
      'unit_id',
    ]);
    expect(names).toEqual([
      { name: 'analysis_candidates' },
      { name: 'asset_people' },
      { name: 'asset_roles' },
      { name: 'asset_sensitivity' },
      { name: 'asset_terms' },
      { name: 'attachment_files' },
      { name: 'bibliography' },
      { name: 'conversations' },
      { name: 'custom_field_definitions' },
      { name: 'custom_field_options' },
      { name: 'custom_field_values' },
      { name: 'diagnostic_deliveries' },
      { name: 'edit_receipts' },
      { name: 'fieldwork_asset_languages' },
      { name: 'fieldwork_metadata' },
      { name: 'language_aliases' },
      { name: 'language_catalog_history' },
      { name: 'language_display_names' },
      { name: 'language_distribution_places' },
      { name: 'language_observations' },
      { name: 'languages' },
      { name: 'layer_lane_locks' },
      { name: 'layer_languages' },
      { name: 'layer_links' },
      { name: 'layers' },
      { name: 'lexemes' },
      { name: 'local_id_map' },
      { name: 'manuscript_languages' },
      { name: 'manuscript_people' },
      { name: 'manuscript_roles' },
      { name: 'manuscript_source_alignments' },
      { name: 'manuscript_terms' },
      { name: 'manuscripts' },
      { name: 'media' },
      { name: 'media_cleanups' },
      { name: 'messages' },
      { name: 'model_runs' },
      { name: 'morphemes' },
      { name: 'naming_prefixes' },
      { name: 'naming_presets' },
      { name: 'notes' },
      { name: 'orthographies' },
      { name: 'orthography_bridges' },
      { name: 'participant_terms' },
      { name: 'person_languages' },
      { name: 'person_serials' },
      { name: 'points' },
      { name: 'project' },
      { name: 'project_asset_links' },
      { name: 'project_assets' },
      { name: 'project_language_display' },
      { name: 'project_languages' },
      { name: 'project_members' },
      { name: 'project_roles' },
      { name: 'project_source_files' },
      { name: 'reception_batches' },
      { name: 'sources' },
      { name: 'speaker_consent_evidence' },
      { name: 'speakers' },
      { name: 'text_save_receipts' },
      { name: 'token_lexeme_links' },
      { name: 'tokens' },
      { name: 'transcription_acceptances' },
      { name: 'unit_recipients' },
      { name: 'unit_span_maps' },
      { name: 'unit_text_audios' },
      { name: 'unit_text_drafts' },
      { name: 'unit_text_language_evidence' },
      { name: 'unit_text_language_ranges' },
      { name: 'unit_texts' },
      { name: 'unit_time_drafts' },
      { name: 'units' },
    ]);
  });

  it('rejects an empty project title and keeps a nonempty map', () => {
    const db = open();
    expect(
      constraintCode(() => {
        db.prepare(
          'INSERT INTO project (id, title_json, created_at, updated_at) VALUES (?, ?, ?, ?)',
        ).run('p', '{}', T, T);
      }),
    ).toMatch(/^SQLITE_CONSTRAINT/);
    db.prepare(
      'INSERT INTO project (id, title_json, created_at, updated_at) VALUES (?, ?, ?, ?)',
    ).run('p', '{"und":"项目"}', T, T);
    const settings = db.prepare('SELECT settings_json FROM project WHERE id = ?').get('p') as {
      settings_json: string;
    };
    db.close();
    expect(settings.settings_json).toBe('{}');
  });

  it('rejects a bad layer enum, a duplicate key, and a parent in another manuscript', () => {
    const db = open();
    seed(db);
    layer(db, 'ly1', 'ms1', 'tx');
    expect(
      constraintCode(() => {
        db.prepare(
          `INSERT INTO layers (
          id, manuscript_id, key, name_json, tier_type, content_type, sort_order, created_at, updated_at
        ) VALUES ('ly-bad', 'ms1', 'other', '{}', 'paragraph', 'transcription', 0, ?, ?)`,
        ).run(T, T);
      }),
    ).toBe('SQLITE_CONSTRAINT_CHECK');
    expect(constraintCode(() => layer(db, 'ly-dup', 'ms1', 'tx'))).toBe('SQLITE_CONSTRAINT_UNIQUE');
    layer(db, 'ly2', 'ms2', 'tx');
    expect(constraintCode(() => layer(db, 'ly-cross', 'ms1', 'child', 'ly2'))).toBe(
      'SQLITE_CONSTRAINT_FOREIGNKEY',
    );
    layer(db, 'ly-child', 'ms1', 'child', 'ly1');
    db.close();
  });

  it('rejects a missing recording, a backwards interval, and a parent unit in another manuscript', () => {
    const db = open();
    seed(db);
    layer(db, 'ly1', 'ms1', 'tx');
    layer(db, 'ly2', 'ms2', 'tx');
    expect(
      constraintCode(() => {
        db.prepare(
          'INSERT INTO manuscripts (id, title_json, asset_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        ).run('ms-missing', '{"und":"M"}', 'missing', T, T);
      }),
    ).toBe('SQLITE_CONSTRAINT_TRIGGER');
    const insertUnit = db.prepare(
      `INSERT INTO units (
        id, layer_id, speaker_id, parent_unit_id, start_ms, end_ms, sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    expect(constraintCode(() => insertUnit.run('u-back', 'ly1', null, null, 2, 1, 0, T, T))).toBe(
      'SQLITE_CONSTRAINT_CHECK',
    );
    insertUnit.run('u1', 'ly1', null, null, 0, 1, 0, T, T);
    insertUnit.run('u2', 'ly2', 'sp', null, 0, 1, 0, T, T);
    expect(constraintCode(() => insertUnit.run('u-cross', 'ly1', null, 'u2', 2, 3, 1, T, T))).toBe(
      'SQLITE_CONSTRAINT_TRIGGER',
    );
    insertUnit.run('u-child', 'ly1', null, 'u1', 2, 3, 1, T, T);
    expect(
      constraintCode(() => {
        db.prepare('UPDATE units SET analysis_graph_json = ? WHERE id = ?').run('[]', 'u1');
      }),
    ).toBe('SQLITE_CONSTRAINT_CHECK');
    expect(
      constraintCode(() => {
        db.prepare('UPDATE units SET analysis_generation = ? WHERE id = ?').run(-1, 'u1');
      }),
    ).toBe('SQLITE_CONSTRAINT_CHECK');
    expect(
      constraintCode(() => insertUnit.run('u-speaker', 'ly1', 'missing', null, 4, 5, 2, T, T)),
    ).toBe('SQLITE_CONSTRAINT_FOREIGNKEY');
    db.close();
  });

  it('rejects a zero-length span, a fractional millisecond, and same-speaker overlap', () => {
    const db = open();
    seed(db);
    layer(db, 'ly1', 'ms1', 'tx');
    const insertUnit = db.prepare(
      `INSERT INTO units (
        id, layer_id, speaker_id, start_ms, end_ms, sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    expect(constraintCode(() => insertUnit.run('u-zero', 'ly1', null, 0, 0, 0, T, T))).toBe(
      'SQLITE_CONSTRAINT_CHECK',
    );
    expect(constraintCode(() => insertUnit.run('u-frac', 'ly1', null, 0.5, 1.5, 0, T, T))).toBe(
      'SQLITE_CONSTRAINT_CHECK',
    );
    insertUnit.run('u1', 'ly1', null, 0, 1000, 0, T, T);
    expect(constraintCode(() => insertUnit.run('u-over', 'ly1', null, 500, 1500, 1, T, T))).toBe(
      'SQLITE_CONSTRAINT_TRIGGER',
    );
    insertUnit.run('u-bare', 'ly1', null, null, null, 2, T, T);
    expect(
      constraintCode(() => {
        db.prepare(
          `INSERT INTO model_runs (
            id, manuscript_id, media_id, layer_id, lifecycle_generation, model_id, model_version,
            manifest_sha256, capability, params_json, range_start_ms, range_end_ms, started_at,
            finished_at, status
          ) VALUES (
            'run-frac', 'ms1', 'm1', 'ly1', 0, 'm', '1', 'abc', 'transcribe', '{}', 0.5, 1.5, ?, ?, 'ok'
          )`,
        ).run(T, T);
      }),
    ).toBe('SQLITE_CONSTRAINT_CHECK');
    insertUnit.run('u-other', 'ly1', 'sp', 5, 15, 1, T, T);
    db.prepare(
      `INSERT INTO manuscripts (id, title_json, created_at, updated_at) VALUES ('ms-text', '{"und":"Text"}', ?, ?)`,
    ).run(T, T);
    layer(db, 'ly-text', 'ms-text', 'tx');
    expect(
      constraintCode(() => {
        db.prepare(
          `INSERT INTO layers (
            id, manuscript_id, key, name_json, tier_type, content_type, sort_order, created_at, updated_at
          ) VALUES ('ly-point', 'ms-text', 'pt', '{}', 'time-aligned', 'point', 1, ?, ?)`,
        ).run(T, T);
      }),
    ).toBe('SQLITE_CONSTRAINT_TRIGGER');
    db.close();
  });

  it('rejects a duplicate token index and an unknown note target', () => {
    const db = open();
    seed(db);
    layer(db, 'ly1', 'ms1', 'tx');
    db.prepare(
      `INSERT INTO units (
        id, layer_id, start_ms, end_ms, sort_order, created_at, updated_at
      ) VALUES ('u1', 'ly1', 0, 1, 0, ?, ?)`,
    ).run(T, T);
    db.prepare(
      `INSERT INTO tokens (
        id, unit_id, token_index, form_json, gloss_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run('t1', 'u1', 0, '{"default":"a"}', '{}', T, T);
    expect(
      constraintCode(() => {
        db.prepare(
          `INSERT INTO tokens (
            id, unit_id, token_index, form_json, gloss_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).run('t2', 'u1', 0, '{"default":"b"}', '{}', T, T);
      }),
    ).toBe('SQLITE_CONSTRAINT_UNIQUE');
    expect(
      constraintCode(() => {
        db.prepare(
          'INSERT INTO notes (id, anchor_kind, content_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        ).run('n1', 'speaker', '{}', T, T);
      }),
    ).toBe('SQLITE_CONSTRAINT_CHECK');
    db.close();
  });

  it('rejects empty codes but permits distinct nodes sharing an ISO 639-3', () => {
    const db = open();
    const insert = db.prepare(
      `INSERT INTO languages (id, name_json, source_type, iso6393, created_at, updated_at)
       VALUES (?, '{"en":"Example"}', 'user-custom', ?, ?, ?)`,
    );
    expect(constraintCode(() => insert.run('l1', '', T, T))).toBe('SQLITE_CONSTRAINT_CHECK');
    insert.run('l1', 'eng', T, T);
    insert.run('l2', 'eng', T, T);
    db.close();
  });

  it('keeps an entry body and a resource body apart', () => {
    const db = open();
    const insert = db.prepare(
      `INSERT INTO lexemes (id, kind, entry_json, resource_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    expect(constraintCode(() => insert.run('both', 'entry', '{}', '{}', T, T))).toBe(
      'SQLITE_CONSTRAINT_CHECK',
    );
    insert.run('entry', 'entry', '{}', null, T, T);
    insert.run('resource', 'resource', null, '{}', T, T);
    expect(constraintCode(() => insert.run('resource-2', 'resource', null, '{}', T, T))).toBe(
      'SQLITE_CONSTRAINT_UNIQUE',
    );
    db.close();
  });

  it('rejects a bad attachment state and a second link from the same lexeme', () => {
    const db = open();
    db.prepare(
      `INSERT INTO lexemes (id, kind, entry_json, created_at, updated_at)
       VALUES ('entry', 'entry', '{}', ?, ?)`,
    ).run(T, T);
    const sha = 'ab'.repeat(32);
    const file = db.prepare(
      `INSERT INTO attachment_files (
        id, sha256, relpath, byte_size, kind, mime_type, state, created_at
      ) VALUES (?, ?, ?, 1, 'image', 'image/png', ?, ?)`,
    );
    expect(
      constraintCode(() => file.run('bad', sha, `attachments/objects/${sha}`, 'gone', T)),
    ).toBe('SQLITE_CONSTRAINT_CHECK');
    file.run('f', sha, `attachments/objects/${sha}`, 'ready', T);
    const asset = db.prepare(
      'INSERT INTO project_assets(id,file_id,display_name,created_at,updated_at) VALUES (?,?,?,?,?)',
    );
    expect(constraintCode(() => asset.run('empty', 'f', '', T, T))).toBe('SQLITE_CONSTRAINT_CHECK');
    asset.run('a1', 'f', 'a.png', T, T);
    asset.run('a2', 'f', 'b.png', T, T);
    expect(
      db
        .prepare('PRAGMA table_info(project_assets)')
        .all()
        .map((row) => (row as { name: string }).name),
    ).toEqual([
      'cloud_processing',
      'id',
      'media_id',
      'file_id',
      'source_file_id',
      'media_qualification_status',
      'display_name',
      'description',
      'source_text',
      'license_text',
      'access_text',
      'sharing_allowed',
      'metadata_revision',
      'lifecycle_generation',
      'created_at',
      'updated_at',
      'deleted_at',
      'retain_until',
      'reminder_shown_at',
    ]);
    expect(
      constraintCode(() =>
        db
          .prepare("UPDATE project_assets SET media_qualification_status='invented' WHERE id='a1'")
          .run(),
      ),
    ).toBe('SQLITE_CONSTRAINT_CHECK');
    expect(
      constraintCode(() =>
        db
          .prepare("UPDATE project_assets SET media_qualification_status='ready' WHERE id='a1'")
          .run(),
      ),
    ).toBe('SQLITE_CONSTRAINT_CHECK');
    db.prepare(
      "UPDATE project_assets SET media_qualification_status='no-audio' WHERE id='a1'",
    ).run();

    const link = db.prepare(
      'INSERT INTO project_asset_links(id,asset_id,lexeme_id,created_at,updated_at) VALUES (?,?,?,?,?)',
    );
    link.run('l1', 'a1', 'entry', T, T);
    expect(constraintCode(() => link.run('l2', 'a1', 'entry', T, T))).toBe(
      'SQLITE_CONSTRAINT_UNIQUE',
    );
    link.run('l3', 'a2', 'entry', T, T);
    db.close();
  });
});

it('pins the independent format-48 draft and language ownership columns', () => {
  const db = open();
  try {
    const columns = (table: string) =>
      (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
    expect(columns('unit_text_drafts')).toEqual([
      'base_text_id',
      'base_form_revision',
      'base_layer_language_basis',
      'base_role',
      'basis_needs_review',
      'unit_id',
      'layer_id',
      'raw_input',
      'base_body',
      'provenance_json',
      'updated_at',
    ]);
    expect(columns('unit_text_language_ranges')).toEqual([
      'id',
      'text_id',
      'layer_id',
      'start_utf16',
      'end_utf16',
      'state',
      'language_id',
      'reason',
    ]);
    expect(columns('unit_text_language_evidence')).toEqual([
      'id',
      'range_id',
      'layer_id',
      'language_id',
      'source_range_id',
      'was_explicit',
      'source_body',
      'source_start_utf16',
      'source_end_utf16',
    ]);
    for (const [table, owner] of [
      ['unit_text_language_ranges', 'unit_texts'],
      ['unit_text_language_evidence', 'unit_text_language_ranges'],
    ]) {
      const keys = db.prepare(`PRAGMA foreign_key_list(${table})`).all() as {
        table: string;
        on_delete: string;
      }[];
      expect(keys.filter((k) => k.table === owner).map((k) => k.on_delete)).toEqual([
        'CASCADE',
        'CASCADE',
      ]);
      expect(keys.filter((k) => k.table === 'layer_languages').map((k) => k.on_delete)).toEqual([
        'NO ACTION',
        'NO ACTION',
      ]);
    }
  } finally {
    db.close();
  }
});

it('reserves provenance for shared written transcriptions and removes only layer access rights', () => {
  const db = open();
  try {
    const columns = (table: string) =>
      (db.pragma('table_info(' + table + ')') as { name: string }[]).map((c) => c.name);
    expect(columns('layers')).not.toContain('access_rights');
    expect(columns('layers')).toContain('conversion_source_json');
    expect(columns('speakers')).toContain('access_rights');
    seed(db);
    layer(db, 'a', 'ms1', 'a');
    const set = db.prepare("UPDATE layers SET conversion_source_json=? WHERE id='a'");
    expect(constraintCode(() => set.run('{}'))).toBe('SQLITE_CONSTRAINT_CHECK');
    db.exec("UPDATE layers SET tier_type='symbolic-association' WHERE id='a'");
    expect(constraintCode(() => set.run('[]'))).toBe('SQLITE_CONSTRAINT_CHECK');
    expect(set.run('{}').changes).toBe(1);
  } finally {
    db.close();
  }
});
