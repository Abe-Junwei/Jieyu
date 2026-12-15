import Database from 'better-sqlite3';
import { it, expect } from 'vitest';
import { DESKTOP_PROJECT_SCHEMA_SQL } from './schema';

function fixture() {
  const db = new Database(':memory:');
  db.exec(DESKTOP_PROJECT_SCHEMA_SQL);
  db.exec(`INSERT INTO languages(id,name_json,source_type,created_at,updated_at,iso6393)
 VALUES ('p','{}','user-custom','t','t','eng'),('c','{}','user-custom','t','t','eng');
 UPDATE languages SET parent_id='p' WHERE id='c'`);
  return db;
}
it('rejects loops and preserves ordered places including zero and missing coordinates', () => {
  const db = fixture();
  try {
    expect(() => db.exec("UPDATE languages SET parent_id='c' WHERE id='p'")).toThrow();
    const add = db.prepare(
      "INSERT INTO language_distribution_places(id,language_id,sort_order,description,latitude,longitude) VALUES (?, 'c',?,'A',?,?)",
    );
    add.run('x', 0, 0, 0);
    add.run('y', 1, null, null);
    for (const coords of [
      [null, 1],
      [0, null],
      [91, 1],
      [1, -181],
      [Infinity, 0],
    ])
      expect(() => add.run('z', 2, ...coords)).toThrow();
    expect(
      db.prepare('SELECT id,latitude FROM language_distribution_places ORDER BY sort_order').all(),
    ).toEqual([
      { id: 'x', latitude: 0 },
      { id: 'y', latitude: null },
    ]);
  } finally {
    db.close();
  }
});
it('keeps independent preferred observations per year and group including unknown year', () => {
  const db = fixture();
  try {
    const add = db.prepare(
      "INSERT INTO language_observations(id,language_id,kind,year,is_preferred,literacy_rate) VALUES (?,'c','literacy',?,?,?)",
    );
    add.run('a', null, 1, 0);
    add.run('b', 2000, 1, 100);
    add.run('c', 2000, 0, 50);
    add.run('first', 1, 1, 0);
    add.run('last', 9999, 1, 100);
    expect(
      db.prepare('SELECT year FROM language_observations WHERE is_preferred=1 ORDER BY year').all(),
    ).toEqual([{ year: null }, { year: 1 }, { year: 2000 }, { year: 9999 }]);
    for (const year of [null, 2000, 0, 10000, 1.5])
      expect(() => add.run('d', year, 1, 10)).toThrow();
    for (const rate of [null, -1, 101]) expect(() => add.run('d', 2001, 0, rate)).toThrow();
    expect(() =>
      db.exec("UPDATE language_observations SET speaker_count_l1=3 WHERE id='b'"),
    ).toThrow();
  } finally {
    db.close();
  }
});
