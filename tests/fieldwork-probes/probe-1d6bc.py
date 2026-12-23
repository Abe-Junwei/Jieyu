"""Candidate-only SQLite experiment. No Electron or project access. Python 3.10+, SQLite 3.37+."""

from contextlib import closing, contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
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
        cwd=Path(__file__).resolve().parents[2],
        text=True,
    )
    .split("SCHEMA_SQL = `")[1]
    .split("`;")[0]
)


def sql_blocks(domain):
    spec = (
        Path(__file__).resolve().parents[2]
        / "docs/execution/specs"
        / ("desktop-fieldwork-" + domain)
        / "design.md"
    )
    return re.findall(
        r"^```sql\n(.*?)^```", spec.read_text(encoding="utf8"), re.M | re.S
    )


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
    payload = root / "bytes"
    payload.write_bytes(b"synthetic")
    sha = hashlib.sha256(payload.read_bytes()).hexdigest()
    with closing(connect(path)) as d:
        d.executescript(base + c)
        d.executescript("""
        INSERT INTO project(id,title_json,created_at,updated_at) VALUES('p','{"und":"Probe"}','t','t');
        INSERT INTO manuscripts(id,title_json,created_at,updated_at) VALUES('m0','{"und":"Draft"}','t','t');
        """)
        d.execute(
            "INSERT INTO attachment_files VALUES('file',?,?,9,'image','image/png','ready','t')",
            (sha, "attachments/objects/" + sha),
        )
        d.executemany(
            "INSERT INTO project_assets(id,file_id,display_name,created_at,updated_at) VALUES(?,'file',?,'t','t')",
            [('a', 'one.png'), ('b', 'two.png')],
        )
        d.executemany(
            "INSERT INTO project_folders VALUES(?,?,?,lower(?3),1)",
            [("x", None, "X"), ("y", "x", "Y"), ("z", None, "Z")],
        )
        for sql in [
            "INSERT INTO project_folders VALUES('dup',NULL,'X','x',1)",
            "INSERT INTO project_folders VALUES('dup','x','Y','y',1)",
            "UPDATE manuscripts SET folder_id='missing'",
            "UPDATE project_folders SET revision=revision+1,parent_id=id",
        ]:
            with reject():
                d.execute(sql)
        with reject(ValueError):
            move(d, [("project_folders", "x", 1)], "y")
        assert reachable(d)
        with reject(ValueError), txn(d):
            d.execute("UPDATE project_folders SET revision=revision+1,parent_id='y' WHERE id='x'")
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
            assert one(d, "SELECT id FROM manuscripts WHERE folder_id='y'") == "m0"
            move(d, [("project_assets", "b", 1)], "y", op="place-b")
            assert (
                one(d, "SELECT location_revision FROM project_assets WHERE id='b'") == 2
            )
            assert one(d, "SELECT count(*) FROM project_assets WHERE file_id='file'") == 2
            assert hashlib.sha256(payload.read_bytes()).hexdigest() == sha
    print("C reopen + SQLite backup readback OK")
    with closing(connect(":memory:")) as d:
        d.executescript(base + c)
        d.executemany(
            "INSERT INTO project_folders VALUES(?,?,?,lower(?3),1)",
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
                "UPDATE project_folders SET revision=revision+1,parent_id=CAST(CAST(id AS INTEGER)-1 AS TEXT) WHERE id!='0'"
            )
        start = time.perf_counter()
        assert len(descendants(d, "0")) == 10000
        assert reachable(d)
        print("10k chain closure ms", round((time.perf_counter() - start) * 1000, 2))


if __name__ == "__main__":
    print("SQLite", sqlite3.sqlite_version)
    with TemporaryDirectory() as tmp:
        test(Path(tmp))
