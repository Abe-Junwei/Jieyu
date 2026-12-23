"""Candidate-only SQLite experiment. No Electron or project access. Python 3.10+, SQLite 3.37+."""

from concurrent.futures import ThreadPoolExecutor
from contextlib import closing, contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Barrier
import hashlib
import re
import sqlite3
import subprocess
import time

if not __debug__:
    raise RuntimeError("Run without -O")
base = (
    subprocess.check_output(
        [
            "git",
            "show",
            "07ce58681f2022661da3139374c19abc29e1c310:src/db/desktop/schema.ts",
        ],
        cwd=Path(__file__).resolve().parents[1],
        text=True,
    )
    .split("SCHEMA_SQL = `")[1]
    .split("`;")[0]
)


def sql_blocks(domain):
    spec = (
        Path(__file__).resolve().parents[1]
        / "docs/execution/specs"
        / ("desktop-fieldwork-" + domain)
        / "design.md"
    )
    return re.findall(
        r"^```sql\n(.*?)^```", spec.read_text(encoding="utf8"), re.M | re.S
    )


legacy = Path(__file__).resolve().parent / "fixtures/legacy-1d6b.sql"
columns, guards = legacy.read_text(encoding="utf8").strip().split("\n-- LEGACY GUARDS\n")
b = base
for block in columns.strip().split("\n\n"):
    name, fields = block.split("\n", 1)
    marker = "CREATE TABLE " + name.removeprefix("-- ") + " ("
    assert b.count(marker) == 1
    b = b.replace(marker, marker + fields + ",")
b += guards
c = next(
    block
    for block in sql_blocks("folders")
    if block.startswith("CREATE TABLE project_folders(")
)
tables = ("manuscripts", "project_assets")


def connect(path):
    d = sqlite3.connect(path, isolation_level=None, timeout=15)
    d.execute("PRAGMA foreign_keys=ON")
    return d


@contextmanager
def txn(d):
    with d:
        d.execute("BEGIN IMMEDIATE")
        yield


@contextmanager
def reject(error=sqlite3.IntegrityError):
    try:
        yield
    except error:
        return
    raise AssertionError("expected rejection")


def one(d, q, args=()):
    return d.execute(q, args).fetchone()[0]


def issue(d, op, kind="doc", fail=False):
    with txn(d):
        old = d.execute(
            "SELECT digest,result_json FROM edit_receipts WHERE operation_id=?", (op,)
        ).fetchone()
        digest = hashlib.sha256((kind + op).encode()).hexdigest()
        if old:
            if old[0] != digest:
                raise ValueError("different request")
            return int(old[1])
        row = d.execute(
            "UPDATE identifier_counters SET high_water=high_water+1 WHERE kind=? AND high_water<9007199254740991 RETURNING high_water",
            (kind,),
        ).fetchone()
        if not row:
            raise OverflowError
        n = row[0]
        if kind == "doc":
            d.execute(
                "INSERT INTO manuscripts(id,serial,title_json,created_at,updated_at) VALUES(?,?,'{\"und\":\"Probe\"}','t','t')",
                (op, n),
            )
        else:
            d.execute(
                "INSERT INTO project_assets(id,serial,number_kind,file_id,display_name,created_at,updated_at) VALUES(?,?,?,'file','same','t','t')",
                (op, n, kind),
            )
        if fail:
            raise ValueError("before receipt")
        d.execute(
            "INSERT INTO edit_receipts VALUES(?,'probe',?,'p',NULL,?,'t')",
            (op, digest, str(n)),
        )
        return n


tree = """WITH RECURSIVE sub(id) AS (SELECT id FROM project_folders WHERE id=?
 UNION SELECT f.id FROM project_folders f JOIN sub ON f.parent_id=sub.id) SELECT id FROM sub"""


def descendants(d, key):
    return {r[0] for r in d.execute(tree, (key,))}


def reachable(d):
    # Valid adjacency tree: every row is reachable from a NULL parent.
    return bool(
        one(
            d,
            """WITH RECURSIVE visible(id) AS (
       SELECT id FROM project_folders WHERE parent_id IS NULL
       UNION SELECT f.id FROM project_folders f JOIN visible v ON f.parent_id=v.id
    ) SELECT (SELECT count(*) FROM visible)=(SELECT count(*) FROM project_folders)""",
        )
    )


def scope(d, key):
    folders = d.execute(
        "SELECT * FROM project_folders WHERE id IN (" + tree + ") ORDER BY id", (key,)
    ).fetchall()
    members = [
        (table, row)
        for table in tables
        for row in d.execute(
            f"SELECT id,folder_id,location_revision,lifecycle_generation,deleted_at FROM {table} WHERE folder_id IN ("
            + tree
            + ") ORDER BY id",
            (key,),
        )
    ]
    return folders, members


def move(d, items, target, project="p", preview=None, op=None):
    with txn(d):
        if project != one(d, "SELECT id FROM project"):
            raise ValueError
        digest = hashlib.sha256(repr((project, items, target)).encode()).hexdigest()
        if op:
            receipt = d.execute(
                "SELECT digest FROM edit_receipts WHERE operation_id=? AND kind='move'",
                (op,),
            ).fetchone()
            if receipt:
                if digest != receipt[0]:
                    raise ValueError("changed request")
                return
        if preview and scope(d, preview[0]) != preview[1]:
            raise ValueError("changed scope")
        for table, key, revision in items:
            if table == "project_folders":
                if target in descendants(d, key):
                    raise ValueError("cycle")
                q = "UPDATE project_folders SET parent_id=?,revision=revision+1 WHERE id=? AND revision=?"
            else:
                assert table in tables
                q = f"UPDATE {table} SET folder_id=?,location_revision=location_revision+1 WHERE id=? AND location_revision=? AND deleted_at IS NULL"
            if d.execute(q, (target, key, revision)).rowcount != 1:
                raise ValueError("stale")
        if op:
            d.execute(
                "INSERT INTO edit_receipts VALUES(?,'move',?,'p',NULL,'{}','t')",
                (op, digest),
            )


def test(root):
    path = root / "candidate.sqlite"
    for sql in [b, base + c]:
        with closing(connect(":memory:")) as d:
            d.executescript(sql)
    payload = root / "bytes"
    payload.write_bytes(b"synthetic")
    sha = hashlib.sha256(payload.read_bytes()).hexdigest()
    with closing(connect(path)) as d:
        d.executescript(b + c)
        d.execute(
            "INSERT INTO project(id,title_json,created_at,updated_at,short_code) VALUES('p','{\"und\":\"Probe\"}','t','t','P')"
        )
        with reject():
            d.execute("UPDATE project SET short_code='a_b'")
        doc_sql = """INSERT INTO manuscripts(id,serial,title_json,created_at,updated_at)
        VALUES('bad-doc',?,'{"und":"Out of range"}','t','t')"""
        asset_sql = """INSERT INTO project_assets(id,serial,number_kind,file_id,display_name,created_at,updated_at)
        VALUES('bad-asset',?,'img','file','probe','t','t')"""
        for sql, msg in [(doc_sql, "doc"), (asset_sql, "asset")]:
            try:
                d.execute(sql, (1,))
            except sqlite3.IntegrityError as e:
                assert str(e) == msg + " serial exceeds counter"
            else:
                raise AssertionError("missing slot accepted")
        d.executemany(
            "INSERT INTO identifier_counters VALUES(?,0)",
            [(k,) for k in ("doc", "aud", "vid", "img", "res")],
        )
        d.execute(
            "INSERT INTO attachment_files VALUES('file',?,?,9,'image','image/png','ready','t')",
            (sha, "attachments/objects/" + sha),
        )
    barrier = Barrier(8)

    def writer(i):
        with closing(connect(path)) as d:
            barrier.wait(10)
            return issue(d, "m" + str(i % 6))

    with ThreadPoolExecutor(8) as pool:
        nums = list(pool.map(writer, range(8)))
    assert sorted(set(nums)) == list(range(1, 7)) and nums[:2] == nums[6:]
    with closing(connect(path)) as d:
        for recursive in (0, 1):
            d.execute(f"PRAGMA recursive_triggers={recursive}")
            with reject():
                d.execute("INSERT OR REPLACE INTO identifier_counters VALUES('doc',0)")
            assert (
                one(d, "SELECT high_water FROM identifier_counters WHERE kind='doc'")
                == 6
            )
        for q in [
            "UPDATE project SET short_code='new'",
            "UPDATE identifier_counters SET high_water=0 WHERE kind='doc'",
            "DELETE FROM identifier_counters",
            "UPDATE manuscripts SET serial=777 WHERE id='m0'",
        ]:
            with reject():
                d.execute(q)
        with reject():
            d.execute(
                "INSERT INTO manuscripts(id,serial,title_json,created_at,updated_at) SELECT 'dup',serial,title_json,created_at,updated_at FROM manuscripts WHERE id='m0'"
            )
        with reject(ValueError), txn(d):
            d.execute("DELETE FROM manuscripts")
            with reject():
                d.execute("UPDATE project SET short_code='new'")
            raise ValueError("rollback simulated purge")
        with reject(ValueError):
            issue(d, "m0", "img")
        with reject(ValueError):
            issue(d, "bad", fail=True)
        assert one(d, "SELECT count(*) FROM manuscripts") == 6
        assert issue(d, "a", "img") == 1 and issue(d, "b", "img") == 2
        assert one(d, "SELECT count(DISTINCT file_id) FROM project_assets") == 1
        with reject():
            d.execute("UPDATE project_assets SET serial=1 WHERE id='b'")
        with reject():
            d.execute("UPDATE project_assets SET number_kind='res' WHERE id='b'")
        with reject():
            d.execute(
                "INSERT INTO project_assets(id,number_kind,serial,file_id,display_name,created_at,updated_at) SELECT 'dup',number_kind,serial,file_id,display_name,created_at,updated_at FROM project_assets WHERE id='b'"
            )
        for sql, n, msg in [(doc_sql, 7, "doc"), (asset_sql, 3, "asset")]:
            try:
                d.execute(sql, (n,))
            except sqlite3.IntegrityError as e:
                assert str(e) == msg + " serial exceeds counter"
            else:
                raise AssertionError("over-limit number accepted")
        # The allocated doc counter must not cover an out-of-range image serial.
        assert (
            one(d, "SELECT high_water FROM identifier_counters WHERE kind='img'") == 2
        )
        assert issue(d, "retired") == 7
        d.execute("DELETE FROM manuscripts WHERE id='retired'")
        assert issue(d, "next") == 8
        snapshot = d.execute("SELECT * FROM manuscripts WHERE id='next'").fetchone()
        d.execute("DELETE FROM manuscripts WHERE id='next'")
        d.execute(
            "INSERT INTO manuscripts VALUES(" + ",".join("?" * len(snapshot)) + ")",
            snapshot,
        )
        assert (
            issue(d, "next") == 8
            and one(d, "SELECT serial FROM manuscripts WHERE id='next'") == 8
        )
        d.execute("UPDATE identifier_counters SET high_water=9999 WHERE kind='doc'")
        assert issue(d, "limit") == 10000
        d.execute(
            "UPDATE identifier_counters SET high_water=9007199254740991 WHERE kind='res'"
        )
        with reject(OverflowError):
            issue(d, "overflow", "res")
        d.execute(
            "INSERT INTO identifier_origins VALUES('a',NULL,'imported','other','asset','src','P_img_0001')"
        )
        d.execute(
            "INSERT INTO identifier_origins VALUES('b',NULL,'derived','p','asset','a','P_img_0001')"
        )
        for sql in [
            "INSERT INTO identifier_origins VALUES('a',NULL,'derived','p','asset','a','P_img_0001')",
            "INSERT INTO identifier_origins VALUES(NULL,'next','derived','p','manuscript','next','P_doc_0008')",
            "INSERT INTO identifier_origins VALUES('a',NULL,'imported','p','asset','b','P_img_0002')",
            "INSERT INTO identifier_origins VALUES('a',NULL,'derived','other','asset','x','Q_img_0001')",
            "UPDATE identifier_origins SET source_object_id='b' WHERE asset_id='b'",
        ]:
            with reject():
                d.execute(sql)
        print(
            "B missing/over-limit counters, derived/imported and self-reference guards OK"
        )
        print("B concurrent/retry, rollback, shared bytes, purge, replay, bounds OK")
        d.executemany(
            "INSERT INTO project_folders VALUES(?,?,?,1)",
            [("x", None, "X"), ("y", "x", "Y"), ("z", None, "Z")],
        )
        for sql in [
            "INSERT INTO project_folders VALUES('dup',NULL,'X',1)",
            "INSERT INTO project_folders VALUES('dup','x','Y',1)",
            "UPDATE manuscripts SET folder_id='missing'",
            "UPDATE project_folders SET parent_id=id",
        ]:
            with reject():
                d.execute(sql)
        with reject(ValueError):
            move(d, [("project_folders", "x", 1)], "y")
        assert reachable(d)
        with reject(ValueError), txn(d):
            d.execute("UPDATE project_folders SET parent_id='y' WHERE id='x'")
            assert not d.execute("PRAGMA foreign_key_check").fetchall()
            if not reachable(d):
                raise ValueError("disconnected cycle")
        assert reachable(d)
        selection = {"x", "y"}
        roots = {
            k
            for k in selection
            if not any(k in descendants(d, j) for j in selection - {k})
        }
        assert roots == {"x"}
        move(d, [("project_folders", k, 1) for k in roots], "z")
        assert descendants(d, "z") == {"x", "y", "z"}
        with reject():
            d.execute("DELETE FROM project_folders WHERE id='x'")
        pair = lambda rev: [("manuscripts", "m0", rev), ("project_assets", "a", rev)]
        with reject(ValueError):
            move(d, pair(1), "y", "other")
        with closing(connect(path)) as other:
            move(other, [pair(1)[1]], "x")
        with reject(ValueError):
            move(d, pair(1), "y")
        assert one(d, "SELECT folder_id FROM manuscripts WHERE id='m0'") is None
        move(d, [pair(1)[0], pair(2)[1]], "y")
        move(d, [pair(2)[0], pair(3)[1]], None)
        move(d, [pair(3)[0], pair(4)[1]], "y")
        move(d, [pair(5)[1]], "z")
        with reject(ValueError):
            move(d, [pair(4)[0], pair(5)[1]], None)
        assert one(d, "SELECT location_revision FROM manuscripts WHERE id='m0'") == 4
        assert one(d, "SELECT folder_id FROM project_assets WHERE id='a'") == "z"
        assert d.execute(
            "SELECT id FROM manuscripts WHERE folder_id IN (" + tree + ")", ("x",)
        ).fetchall() == [("m0",)]
        preview = ("x", scope(d, "x"))
        with closing(connect(path)) as other:
            move(other, [("project_assets", "b", 1)], "y", op="place-b")
        with reject(ValueError):
            move(
                d,
                [("project_folders", "x", 2)],
                None,
                preview=preview,
                op="stale-scope",
            )
        assert one(d, "SELECT parent_id FROM project_folders WHERE id='x'") == "z"
        assert (
            one(
                d, "SELECT count(*) FROM edit_receipts WHERE operation_id='stale-scope'"
            )
            == 0
        )
        with reject(ValueError):
            move(d, [("project_assets", "b", 1)], "x", op="place-b")
        with reject():
            move(d, [("manuscripts", "m0", 4)], "removed", op="missing")
        assert one(d, "SELECT location_revision FROM manuscripts WHERE id='m0'") == 4
        print(
            "C FK, sibling uniqueness, dedup, cycle, subtree, stale last row rollback, undo/redo guards OK"
        )
        with closing(connect(root / "copy")) as out:
            d.backup(out)
    for db in (path, root / "copy"):
        with closing(connect(db)) as d:
            assert (
                not d.execute("PRAGMA foreign_key_check").fetchall()
                and one(d, "PRAGMA integrity_check") == "ok"
            )
            assert (
                one(d, "SELECT serial FROM manuscripts WHERE folder_id='y'") == nums[0]
            )
            assert (
                one(
                    d, "SELECT source_number FROM identifier_origins WHERE asset_id='a'"
                )
                == "P_img_0001"
            )
            move(d, [("project_assets", "b", 1)], "y", op="place-b")
            assert (
                one(d, "SELECT location_revision FROM project_assets WHERE id='b'") == 2
            )
            assert (
                one(
                    d,
                    "SELECT source_object_id FROM identifier_origins WHERE asset_id='b'",
                )
                == "a"
            )
            assert issue(d, "limit") == 10000 and issue(d, "after") == 10001
            assert hashlib.sha256(payload.read_bytes()).hexdigest() == sha
    print("BC reopen + SQLite backup readback OK")
    with closing(connect(":memory:")) as d:
        d.executescript(base + c)
        d.executemany(
            "INSERT INTO project_folders VALUES(?,?,?,1)",
            [(str(i), str((i - 1) // 10) if i else None, str(i)) for i in range(10000)],
        )
        assert reachable(d)
        queries = []
        d.set_trace_callback(queries.append)
        with txn(d):
            assert len(scope(d, "0")[0]) == 10000
        d.set_trace_callback(None)
        assert len([q for q in queries if q.startswith("SELECT")]) == 3
        print("10k scope: 3 reads including both object tables")
        start = time.perf_counter()
        assert len(descendants(d, "0")) == 10000
        print(
            "10k shallow tree closure ms",
            round((time.perf_counter() - start) * 1000, 2),
        )
        with txn(d):
            d.execute(
                "UPDATE project_folders SET parent_id=CAST(CAST(id AS INTEGER)-1 AS TEXT) WHERE id!='0'"
            )
        start = time.perf_counter()
        assert len(descendants(d, "0")) == 10000
        assert reachable(d)
        print("10k chain closure ms", round((time.perf_counter() - start) * 1000, 2))


if __name__ == "__main__":
    print("SQLite", sqlite3.sqlite_version)
    with TemporaryDirectory() as tmp:
        test(Path(tmp))
