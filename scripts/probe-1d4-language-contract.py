#!/usr/bin/env python3
"""Candidate-only format experiment; never opens a user's project or changes schema.ts."""
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import tempfile

ROOT = Path(__file__).resolve().parents[1]
SOURCE = (ROOT / 'src/db/desktop/schema.ts').read_text()
BASE = SOURCE.split('export const DESKTOP_PROJECT_SCHEMA_SQL = `', 1)[1].rsplit('`;', 1)[0]
FREEZE = json.loads((ROOT / 'src/db/desktop/formatFreeze.record.json').read_text())
assert FREEZE['userVersion'] == int(re.search(r'DESKTOP_PROJECT_USER_VERSION = (\d+)', SOURCE)[1])
assert hashlib.sha256(BASE.encode()).hexdigest() == FREEZE['schemaSha256']

# Proposed delta, deliberately outside the production schema/freeze registry.
DELTA = """
CREATE UNIQUE INDEX unit_texts_identity_layer ON unit_texts(id, layer_id);
CREATE TABLE unit_text_language_ranges (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(trim(id)) > 0),
  text_id TEXT NOT NULL,
  layer_id TEXT NOT NULL,
  start_utf16 INTEGER NOT NULL CHECK(typeof(start_utf16)='integer' AND start_utf16>=0),
  end_utf16 INTEGER NOT NULL CHECK(typeof(end_utf16)='integer' AND end_utf16>start_utf16),
  state TEXT NOT NULL CHECK(state IN ('confirmed','pending')),
  language_id TEXT,
  reason TEXT CHECK(reason IN ('boundary','replacement','grapheme','unknown-edit','merge')),
  CHECK((state='confirmed' AND language_id IS NOT NULL AND reason IS NULL)
     OR (state='pending' AND language_id IS NULL AND reason IS NOT NULL)),
  UNIQUE(id, layer_id),
  FOREIGN KEY(text_id,layer_id) REFERENCES unit_texts(id,layer_id)
    DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY(layer_id,language_id) REFERENCES layer_languages(layer_id,language_id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX text_language_ranges_text ON unit_text_language_ranges(text_id,start_utf16);
CREATE INDEX text_language_ranges_member ON unit_text_language_ranges(layer_id,language_id);
CREATE TABLE unit_text_language_evidence (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(trim(id))>0),
  range_id TEXT NOT NULL,
  layer_id TEXT NOT NULL,
  language_id TEXT NOT NULL,
  source_range_id TEXT,
  was_explicit INTEGER NOT NULL CHECK(was_explicit IN (0,1)),
  source_body TEXT NOT NULL,
  source_start_utf16 INTEGER NOT NULL CHECK(typeof(source_start_utf16)='integer' AND source_start_utf16>=0),
  source_end_utf16 INTEGER NOT NULL CHECK(typeof(source_end_utf16)='integer' AND source_end_utf16>source_start_utf16),
  FOREIGN KEY(range_id,layer_id) REFERENCES unit_text_language_ranges(id,layer_id)
    DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY(layer_id,language_id) REFERENCES layer_languages(layer_id,language_id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX text_language_evidence_range ON unit_text_language_evidence(range_id);
CREATE INDEX text_language_evidence_member ON unit_text_language_evidence(layer_id,language_id);
"""
SAFE_BASE = BASE.replace(
    'form_revision INTEGER NOT NULL DEFAULT 0 CHECK (form_revision >= 0)',
    "form_revision INTEGER NOT NULL DEFAULT 0 CHECK (typeof(form_revision)='integer' AND form_revision BETWEEN 0 AND 9007199254740991)",
)
assert SAFE_BASE != BASE
SEED = """
INSERT INTO project(id,title_json,created_at,updated_at) VALUES('p','{"und":"Synthetic"}','t','t');
INSERT INTO languages(id,name_json,source_type,created_at,updated_at) VALUES
 ('a','{"und":"Karang"}','user-custom','t','t'),('b','{"und":"Karang B"}','user-custom','t','t');
INSERT INTO orthographies(id,language_id,name_json,created_at,updated_at) VALUES
 ('oa','a','{"und":"Field A"}','t','t'),('ob','b','{"und":"Field B"}','t','t');
INSERT INTO manuscripts(id,title_json,created_at,updated_at) VALUES('m','{"und":"Synthetic"}','t','t');
BEGIN;
INSERT INTO layers(id,manuscript_id,key,name_json,tier_type,content_type,language_id,sort_order,created_at,updated_at)
 VALUES('l','m','tx','{"und":"Text"}','time-aligned','transcription','a',0,'t','t');
INSERT INTO layer_languages VALUES('l','a',NULL,0),('l','b',NULL,1);
COMMIT;
INSERT INTO units(id,layer_id,sort_order,created_at,updated_at) VALUES('u','l',0,'t','t');
INSERT INTO unit_texts(id,unit_id,layer_id,role,body,updated_at) VALUES('t','u','l','transcription','A😀BC','t');
"""


def boundary(body, at):
    raw = body.encode('utf-16-le')
    if not isinstance(at, int) or not 0 <= at <= len(raw)//2:
        return False
    try:
        raw[:at*2].decode('utf-16-le')
        raw[at*2:].decode('utf-16-le')
        return True
    except UnicodeDecodeError:
        return False


def check_intervals(body, intervals):
    end = 0
    for start, stop in sorted(intervals):
        assert start >= end and start < stop and boundary(body,start) and boundary(body,stop)
        end = stop


def rejected(db, sql):
    try:
        with db:
            db.execute(sql)
    except sqlite3.IntegrityError:
        return
    raise AssertionError('expected constraint rejection: ' + sql)


def main():
    with tempfile.TemporaryDirectory(prefix='jieyu-1d4-') as folder:
        file = Path(folder) / 'candidate.sqlite'
        db = sqlite3.connect(file)
        db.execute('PRAGMA foreign_keys=ON')
        db.executescript(SAFE_BASE + DELTA + SEED)
        with db:
            db.execute("INSERT INTO unit_text_language_ranges VALUES('r','t','l',1,3,'confirmed','b',NULL)")
            db.execute("INSERT INTO unit_text_language_ranges VALUES('q','t','l',3,4,'pending',NULL,'boundary')")
            db.execute("INSERT INTO unit_text_language_evidence VALUES('e','q','l','a',NULL,0,'A😀BC',3,4)")
        for sql in [
            "UPDATE unit_text_language_ranges SET layer_id='missing' WHERE id='r'",
            "UPDATE unit_text_language_ranges SET language_id='missing' WHERE id='r'",
            "UPDATE unit_text_language_ranges SET state='pending' WHERE id='r'",
            "DELETE FROM layer_languages WHERE language_id='b'",
            "UPDATE layer_languages SET orthography_id='ob' WHERE language_id='a'",
        ]:
            rejected(db,sql)
        with db:
            db.execute("UPDATE layers SET language_id='b' WHERE id='l'")
        rejected(db,"DELETE FROM layer_languages WHERE language_id='a'")  # evidence still owns a reference
        expected_ranges = db.execute('SELECT * FROM unit_text_language_ranges ORDER BY id').fetchall()
        expected_evidence = db.execute('SELECT * FROM unit_text_language_evidence').fetchall()
        db.close()
        db = sqlite3.connect(file)
        db.execute('PRAGMA foreign_keys=ON')
        assert db.execute('SELECT * FROM unit_text_language_ranges ORDER BY id').fetchall() == expected_ranges
        assert db.execute('SELECT * FROM unit_text_language_evidence').fetchall() == expected_evidence
        check_intervals('A😀BC',[(1,3),(3,4)])
        for intervals in [[(1,3),(2,4)],[(1,2)],[(0,6)],[(3,3)]]:
            try:
                check_intervals('A😀BC',intervals)
            except AssertionError:
                pass
            else:
                raise AssertionError('invalid UTF-16/current overlap accepted')
        # Existing triggers allocate on insert/body changes, but NOT language-only mutations.
        revision = db.execute('SELECT form_revision FROM project').fetchone()[0]
        with db:
            db.execute("UPDATE unit_text_language_ranges SET language_id='a' WHERE id='r'")
        assert db.execute('SELECT form_revision FROM project').fetchone()[0] == revision
        # Proposed domain transaction explicitly allocates once for a language-only operation.
        with db:
            db.execute('UPDATE project SET form_revision=form_revision+1')
            db.execute("UPDATE unit_texts SET form_revision=(SELECT form_revision FROM project) WHERE id='t'")
        saved = db.execute("SELECT id,body,form_revision FROM unit_texts WHERE id='t'").fetchone()
        # Full-package experiment: inserts run existing revision triggers. Restore submitted
        # revisions only after all rows are inserted, before validation/publication.
        names = [row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")]
        payload = {name: (list(db.execute(f'SELECT * FROM {name}').description),
                          db.execute(f'SELECT * FROM {name}').fetchall()) for name in names}
        restored = sqlite3.connect(':memory:')
        restored.execute('PRAGMA foreign_keys=ON')
        restored.executescript(SAFE_BASE + DELTA)
        with restored:
            restored.execute('PRAGMA defer_foreign_keys=ON')
            for name, (columns, rows) in payload.items():
                keys = ','.join(column[0] for column in columns)
                placeholders = ','.join('?' for _ in columns)
                restored.executemany(f'INSERT INTO {name} ({keys}) VALUES ({placeholders})', rows)
            assert restored.execute("SELECT form_revision FROM unit_texts WHERE id='t'").fetchone()[0] > saved[2]
            restored.execute('UPDATE unit_texts SET form_revision=? WHERE id=?',(saved[2],saved[0]))
            restored.execute('UPDATE project SET form_revision=?',(saved[2],))
            assert restored.execute('PRAGMA foreign_key_check').fetchall() == []
        assert restored.execute('SELECT * FROM unit_text_language_ranges ORDER BY id').fetchall() == db.execute('SELECT * FROM unit_text_language_ranges ORDER BY id').fetchall()
        assert restored.execute('SELECT * FROM unit_text_language_evidence').fetchall() == db.execute('SELECT * FROM unit_text_language_evidence').fetchall()
        restored.close()
        with db:
            db.execute('UPDATE project SET form_revision=9007199254740991')
        rejected(db,"UPDATE unit_texts SET body='overflow' WHERE id='t'")
        assert db.execute("SELECT body FROM unit_texts WHERE id='t'").fetchone()[0] == saved[1]
        with db:
            db.execute('UPDATE project SET form_revision=?',(saved[2],))
        try:
            with db:
                db.execute('UPDATE project SET form_revision=form_revision+1')
                db.execute("UPDATE unit_texts SET body='cancelled' WHERE id='t'")
                raise RuntimeError('cancel')
        except RuntimeError:
            pass
        assert db.execute("SELECT id,body,form_revision FROM unit_texts WHERE id='t'").fetchone() == saved
        # Empty live slots retain identity; undo/redo content gets a newer version via existing trigger.
        with db:
            db.execute('DELETE FROM unit_text_language_evidence')
            db.execute('DELETE FROM unit_text_language_ranges')
            db.execute("UPDATE unit_texts SET body='' WHERE id='t'")
        empty = db.execute("SELECT id,form_revision FROM unit_texts WHERE id='t'").fetchone()
        assert empty[0] == saved[0] and empty[1] > saved[2]
        with db:
            db.execute("UPDATE unit_texts SET body=? WHERE id='t'",(saved[1],))
        assert db.execute("SELECT form_revision FROM unit_texts WHERE id='t'").fetchone()[0] > empty[1]
        assert db.execute('PRAGMA foreign_key_check').fetchall() == []
        db.close()
        db = sqlite3.connect(file)
        assert db.execute("SELECT id,body FROM unit_texts WHERE id='t'").fetchone() == saved[:2]
        db.close()
        print(json.dumps({'baseFormat':FREEZE['userVersion'],'baseSha256':FREEZE['schemaSha256'],
            'candidateDeltaSha256':hashlib.sha256(DELTA.encode()).hexdigest(),
            'candidateSchemaSha256':hashlib.sha256((SAFE_BASE+DELTA).encode()).hexdigest(),
            'sqlite':sqlite3.sqlite_version,'result':'PASS',
            'scope':'candidate SQL/FK/UTF-16/transaction/package-row restore/close-reopen; not production IPC, ICU or package acceptance'}))


if __name__ == '__main__':
    main()
