#!/usr/bin/env python3
"""Replay the approved format experiment; verify the freeze without opening user projects."""
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
BASELINE = '82df707bc36293cf788d174aa2164b115c5ebb59'
SOURCE = subprocess.check_output(['git','show', BASELINE + ':src/db/desktop/schema.ts'], cwd=ROOT, text=True)
BASE = SOURCE.split('export const DESKTOP_PROJECT_SCHEMA_SQL = `', 1)[1].rsplit('`;', 1)[0]
FREEZE = json.loads(subprocess.check_output(['git','show', BASELINE + ':src/db/desktop/formatFreeze.record.json'], cwd=ROOT, text=True))
assert FREEZE['userVersion'] == int(re.search(r'DESKTOP_PROJECT_USER_VERSION = (\d+)', SOURCE)[1])
assert hashlib.sha256(BASE.encode()).hexdigest() == FREEZE['schemaSha256']

DRAFT_COLUMNS = """  base_text_id TEXT NOT NULL CHECK(length(trim(base_text_id))>0),
  base_form_revision INTEGER NOT NULL CHECK(typeof(base_form_revision)='integer' AND base_form_revision BETWEEN 0 AND 9007199254740991),
  base_layer_language_basis TEXT NOT NULL CHECK(length(base_layer_language_basis)=64 AND base_layer_language_basis NOT GLOB '*[^0-9a-f]*'),
  base_role TEXT NOT NULL CHECK(length(trim(base_role))>0),
  basis_needs_review INTEGER NOT NULL DEFAULT 0 CHECK(basis_needs_review IN (0,1)),
"""
REVISION_CHECK = "form_revision INTEGER NOT NULL DEFAULT 0 CHECK (typeof(form_revision)='integer' AND form_revision BETWEEN 0 AND 9007199254740991)"
# Approved delta is reconstructed independently of the production schema/freeze.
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
    ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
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
    ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY(layer_id,language_id) REFERENCES layer_languages(layer_id,language_id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX text_language_evidence_range ON unit_text_language_evidence(range_id);
CREATE INDEX text_language_evidence_member ON unit_text_language_evidence(layer_id,language_id);
"""
SAFE_BASE = BASE.replace(
    'form_revision INTEGER NOT NULL DEFAULT 0 CHECK (form_revision >= 0)',
    REVISION_CHECK,
).replace('CREATE TABLE unit_text_drafts (\n', 'CREATE TABLE unit_text_drafts (\n' + DRAFT_COLUMNS)
assert SAFE_BASE != BASE
LIVE_SOURCE = (ROOT / 'src/db/desktop/schema.ts').read_text()
LIVE_SCHEMA = LIVE_SOURCE.split('export const DESKTOP_PROJECT_SCHEMA_SQL = `', 1)[1].rsplit('`;', 1)[0]
LIVE_FREEZE = json.loads((ROOT / 'src/db/desktop/formatFreeze.record.json').read_text())
assert LIVE_SCHEMA == SAFE_BASE + DELTA
assert LIVE_FREEZE['userVersion'] == 48
assert LIVE_FREEZE['schemaSha256'] == hashlib.sha256(LIVE_SCHEMA.encode()).hexdigest()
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


def basis(db, unit_id='u', layer_id='l'):
    row = db.execute('SELECT id,form_revision,role,body FROM unit_texts WHERE unit_id=? AND layer_id=?',
                     (unit_id,layer_id)).fetchone()
    assert row is not None  # First edit preparation materializes before accepting a draft.
    default = db.execute('SELECT language_id FROM layers WHERE id=?',(layer_id,)).fetchone()[0]
    members = db.execute('SELECT language_id,orthography_id,sort_order FROM layer_languages WHERE layer_id=? ORDER BY sort_order',
                         (layer_id,)).fetchall()
    digest = hashlib.sha256(json.dumps([default,members],separators=(',',':')).encode()).hexdigest()
    return (*row,digest)


def put_draft(db, unit_id='u', layer_id='l'):
    text_id, revision, role, body, digest = basis(db,unit_id,layer_id)
    db.execute('''INSERT INTO unit_text_drafts
      (unit_id,layer_id,raw_input,base_body,base_text_id,base_form_revision,base_role,base_layer_language_basis,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?)''', (unit_id,layer_id,'draft input',body,text_id,revision,role,digest,'t'))


def draft_matches(db, unit_id='u', layer_id='l'):
    if db.execute('SELECT basis_needs_review FROM unit_text_drafts WHERE unit_id=? AND layer_id=?',
                  (unit_id,layer_id)).fetchone() == (1,):
        return False
    stored = db.execute('''SELECT base_text_id,base_form_revision,base_role,base_body,base_layer_language_basis
      FROM unit_text_drafts WHERE unit_id=? AND layer_id=?''',(unit_id,layer_id)).fetchone()
    return stored == basis(db,unit_id,layer_id)


def assert_package_versions(counter, versions):
    assert type(counter) is int and 0 <= counter <= 9007199254740991
    assert all(type(v) is int and 0 <= v <= counter for _,v in versions)


# One semantic predicate for host preview and history guard; identity-only rows do not block.
PAYLOAD = """(body<>'' OR provenance_json IS NOT NULL OR self_certainty IS NOT NULL
  OR ungrammatical IS NOT NULL OR actual_form IS NOT NULL OR target_form IS NOT NULL
  OR form_ranges_json<>'[]'
  OR EXISTS(SELECT 1 FROM notes WHERE unit_text_id=unit_texts.id)
  OR EXISTS(SELECT 1 FROM unit_text_audios WHERE unit_text_id=unit_texts.id)
  OR EXISTS(SELECT 1 FROM unit_text_language_ranges WHERE text_id=unit_texts.id))"""


def check_host_identity(db):
    with db:
        db.execute("INSERT INTO layers(id,manuscript_id,key,name_json,tier_type,content_type,language_id,sort_order,created_at,updated_at) VALUES('tr','m','tr','{}','symbolic-association','translation','a',1,'t','t')")
        db.execute("INSERT INTO layer_languages VALUES('tr','a',NULL,0)")
        db.execute("INSERT INTO layer_links(id,manuscript_id,layer_id,host_layer_id,link_type,is_preferred,sort_order,created_at) VALUES('link','m','tr','l','direct',1,0,'t')")
        # Explicit first-edit preparation, not a read-side effect or a project-wide basis.
        db.execute("INSERT INTO unit_texts(id,unit_id,layer_id,role,body,updated_at) VALUES('empty','u','tr','translation','','t')")
    empty_basis = basis(db,'u','tr')
    with db:
        db.execute("UPDATE unit_texts SET body='other slot autosave' WHERE id='t2'")
    assert basis(db,'u','tr') == empty_basis
    with db:
        put_draft(db,'u','tr')
    assert draft_matches(db,'u','tr')  # Other-slot autosave no longer rejects first input.
    drafts = db.execute("SELECT COUNT(*) FROM unit_text_drafts WHERE unit_id='u' AND layer_id='tr'").fetchone()[0]
    assert drafts > 0  # The separate draft branch must still block detachment.
    with db:
        db.execute("DELETE FROM unit_text_drafts WHERE layer_id='tr'")
    assert db.execute("SELECT COUNT(*) FROM unit_texts WHERE id='empty'").fetchone()[0] == 1
    assert db.execute("SELECT COUNT(*) FROM unit_texts WHERE id='empty' AND " + PAYLOAD).fetchone()[0] == 0
    assert db.execute("SELECT COUNT(*) FROM units WHERE layer_id='tr' OR id IN (SELECT unit_id FROM unit_texts WHERE layer_id='tr')").fetchone()[0] == 1
    assert db.execute("SELECT COUNT(*) FROM units WHERE layer_id='tr' OR id IN (SELECT unit_id FROM unit_texts WHERE layer_id='tr' AND " + PAYLOAD + ')').fetchone()[0] == 0
    with db:
        db.execute("UPDATE unit_texts SET self_certainty='uncertain' WHERE id='empty'")
    assert db.execute("SELECT COUNT(*) FROM unit_texts WHERE id='empty' AND " + PAYLOAD).fetchone()[0] == 1
    with db:
        db.execute("UPDATE unit_texts SET self_certainty=NULL WHERE id='empty'")
        db.execute("DELETE FROM layer_links WHERE id='link'")
        # Old row-existence guard would reject this host undo; the semantic guard permits it.
        assert db.execute("SELECT 1 FROM unit_texts WHERE id='empty'").fetchone() is not None
        assert db.execute("SELECT 1 FROM unit_texts WHERE id='empty' AND " + PAYLOAD).fetchone() is None
        db.execute("DELETE FROM unit_texts WHERE id='empty'")  # Relation removal destroys this slot.
    with db:
        db.execute("INSERT INTO layer_links(id,manuscript_id,layer_id,host_layer_id,link_type,is_preferred,sort_order,created_at) VALUES('link','m','tr','l','direct',1,0,'t')")
        db.execute("INSERT INTO unit_texts(id,unit_id,layer_id,role,body,updated_at) VALUES('empty','u','tr','translation','','t')")
    assert basis(db,'u','tr')[0] == empty_basis[0]
    assert basis(db,'u','tr')[1] > empty_basis[1]  # Restore identity, reject the old prepared request.


def check_owned_deletion(db):
    # Reproduce P1: delayed FK rejects the old candidate at commit and rolls back the delete.
    old = sqlite3.connect(':memory:')
    old.execute('PRAGMA foreign_keys=ON')
    old.executescript(SAFE_BASE + DELTA.replace('ON DELETE CASCADE ', '') + SEED)
    with old:
        old.execute("INSERT INTO unit_text_language_ranges VALUES('old-r','t','l',1,3,'confirmed','a',NULL)")
    rejected(old,"DELETE FROM unit_texts WHERE id='t'")
    assert old.execute("SELECT id FROM unit_texts WHERE id='t'").fetchone() == ('t',)
    old.close()
    with db:
        db.execute("INSERT INTO unit_text_language_ranges VALUES('r','t','l',1,3,'confirmed','b',NULL)")
        db.execute("INSERT INTO unit_text_language_ranges VALUES('q','t','l',3,4,'pending',NULL,'boundary')")
        db.execute("INSERT INTO unit_text_language_evidence VALUES('e','q','l','a',NULL,0,'A😀BC',3,4)")
        db.execute("INSERT INTO manuscripts(id,title_json,created_at,updated_at) VALUES('keep-m','{}','t','t')")
        db.execute("INSERT INTO layers(id,manuscript_id,key,name_json,tier_type,content_type,language_id,sort_order,created_at,updated_at) VALUES('keep-l','keep-m','tx','{}','time-aligned','transcription','a',0,'t','t')")
        db.execute("INSERT INTO layer_languages VALUES('keep-l','a',NULL,0)")
        db.execute("INSERT INTO units(id,layer_id,sort_order,created_at,updated_at) VALUES('keep-u','keep-l',0,'t','t')")
        db.execute("INSERT INTO unit_texts(id,unit_id,layer_id,role,body,updated_at) VALUES('keep-t','keep-u','keep-l','transcription','kept','t')")
        db.execute("INSERT INTO unit_text_language_ranges VALUES('keep-r','keep-t','keep-l',0,1,'confirmed','a',NULL)")
    target = "SELECT units.id FROM units JOIN layers ON layers.id=units.layer_id WHERE layers.manuscript_id='m'"
    try:
        with db:
            db.execute(f'DELETE FROM unit_texts WHERE unit_id IN ({target})')
            assert db.execute("SELECT COUNT(*) FROM unit_text_language_evidence").fetchone()[0] == 0
            raise RuntimeError('purge interrupted')
    except RuntimeError:
        pass
    assert db.execute("SELECT COUNT(*) FROM unit_text_language_ranges WHERE layer_id='l'").fetchone()[0] == 2
    assert db.execute("SELECT COUNT(*) FROM unit_text_language_evidence").fetchone()[0] == 1
    with db:
        db.execute(f'DELETE FROM unit_texts WHERE unit_id IN ({target})')
        db.execute(f'DELETE FROM unit_text_drafts WHERE unit_id IN ({target})')
        db.execute(f'DELETE FROM units WHERE id IN ({target})')
        db.execute("DELETE FROM layer_links WHERE manuscript_id='m'")
        db.execute("DELETE FROM layer_languages WHERE layer_id IN (SELECT id FROM layers WHERE manuscript_id='m')")
        db.execute("DELETE FROM layers WHERE manuscript_id='m'")
        db.execute("DELETE FROM manuscripts WHERE id='m'")
    assert db.execute('SELECT id FROM unit_text_language_ranges').fetchall() == [('keep-r',)]
    assert db.execute('SELECT * FROM unit_text_language_evidence').fetchall() == []
    assert db.execute('PRAGMA foreign_key_check').fetchall() == []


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
        with db:
            put_draft(db)
            db.execute("INSERT INTO units(id,layer_id,sort_order,created_at,updated_at) VALUES('u2','l',1,'t','t'),('u3','l',2,'t','t')")
            db.execute("INSERT INTO unit_texts(id,unit_id,layer_id,role,body,updated_at) VALUES('t2','u2','l','transcription','other','t'),('deleted-high','u3','l','transcription','temporary','t')")
            db.execute("DELETE FROM unit_texts WHERE id='deleted-high'")
        source_counter = db.execute('SELECT form_revision FROM project').fetchone()[0]
        source_versions = db.execute('SELECT id,form_revision FROM unit_texts ORDER BY id').fetchall()
        assert len(source_versions) == 2 and source_counter > max(v for _,v in source_versions)
        assert draft_matches(db)
        # Full-package experiment: inserts run existing revision triggers. Restore submitted
        # revisions only after all rows are inserted, before validation/publication.
        names = [row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")]
        payload = {name: (list(db.execute(f'SELECT * FROM {name}').description),
                          db.execute(f'SELECT * FROM {name}').fetchall()) for name in names}
        # Reject a forged counter before import, without rewriting submitted draft bases.
        assert_package_versions(source_counter,source_versions)
        bad_counter = max(v for _,v in source_versions)-1
        try:
            assert_package_versions(bad_counter,source_versions)
        except AssertionError:
            pass
        else:
            raise AssertionError('forged project counter was accepted')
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
            assert not draft_matches(restored)  # Why preserving package versions matters.
            restored.executemany('UPDATE unit_texts SET form_revision=? WHERE id=?',
                                 [(revision,text_id) for text_id,revision in source_versions])
            restored.execute('UPDATE project SET form_revision=?',(source_counter,))
            assert restored.execute('SELECT form_revision FROM project').fetchone()[0] == source_counter
            assert restored.execute('SELECT id,form_revision FROM unit_texts ORDER BY id').fetchall() == source_versions
            assert draft_matches(restored)
            assert restored.execute('PRAGMA foreign_key_check').fetchall() == []
        assert restored.execute('SELECT * FROM unit_text_language_ranges ORDER BY id').fetchall() == db.execute('SELECT * FROM unit_text_language_ranges ORDER BY id').fetchall()
        assert restored.execute('SELECT * FROM unit_text_language_evidence').fetchall() == db.execute('SELECT * FROM unit_text_language_evidence').fetchall()
        # Import into an existing project requires review even if IDs/versions happen to collide.
        with restored:
            restored.execute('UPDATE unit_text_drafts SET basis_needs_review=1')
        assert not draft_matches(restored)
        restored.close()
        with db:
            db.execute('UPDATE project SET form_revision=9007199254740991')
        rejected(db,"UPDATE unit_texts SET body='overflow' WHERE id='t'")
        assert db.execute("SELECT body FROM unit_texts WHERE id='t'").fetchone()[0] == saved[1]
        with db:
            db.execute('UPDATE project SET form_revision=?',(source_counter,))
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
        db.close()
        db = sqlite3.connect(file)
        db.execute('PRAGMA foreign_keys=ON')
        assert db.execute("SELECT body FROM unit_texts WHERE id='t'").fetchone()[0] == saved[1]
        assert not draft_matches(db)  # Persisted A→empty→A cannot be accepted by body equality.
        assert db.execute("SELECT raw_input FROM unit_text_drafts WHERE unit_id='u' AND layer_id='l'").fetchone()[0] == 'draft input'
        rejected(db,"UPDATE unit_text_drafts SET base_text_id=NULL WHERE unit_id='u'")
        rejected(db,"UPDATE unit_text_drafts SET base_form_revision=-1 WHERE unit_id='u'")
        rejected(db,"UPDATE unit_text_drafts SET base_layer_language_basis='not-a-digest' WHERE unit_id='u'")
        check_host_identity(db)
        check_owned_deletion(db)
        assert db.execute('PRAGMA foreign_key_check').fetchall() == []
        db.close()
        db = sqlite3.connect(file)
        assert db.execute("SELECT id,body FROM unit_texts WHERE id='keep-t'").fetchone() == ('keep-t','kept')
        assert db.execute("SELECT id FROM unit_texts WHERE id='t'").fetchone() is None
        db.close()
        print(json.dumps({'baseFormat':FREEZE['userVersion'],'baseSha256':FREEZE['schemaSha256'],
            'candidateDeltaSha256':hashlib.sha256((REVISION_CHECK+'\n'+DRAFT_COLUMNS+'\n'+DELTA).encode()).hexdigest(),
            'candidateSchemaSha256':hashlib.sha256((SAFE_BASE+DELTA).encode()).hexdigest(),
            'sqlite':sqlite3.sqlite_version,'result':'PASS',
            'scope':'candidate SQL/FK/UTF-16/durable draft ABA/slot preparation/host payload/owned purge/multi-row package restore/reopen; not production IPC, ICU or package acceptance'}))


if __name__ == '__main__':
    main()
