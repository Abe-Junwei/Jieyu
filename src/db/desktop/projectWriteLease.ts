import type { Database } from 'better-sqlite3';

/** A statement can survive an await and a lock takeover. Check at execution,
 * including RETURNING statements, while keeping reads and close available. */
export function guardProjectWrites(db: Database, check: () => void) {
  const prepare = db.prepare.bind(db);
  const exec = db.exec.bind(db);
  db.exec = (sql) => {
    check();
    return exec(sql);
  };
  db.prepare = (sql) => {
    const statement = prepare(sql);
    if (statement.readonly) return statement;
    const { run, get, all, iterate } = statement;
    statement.run = (...args) => {
      check();
      return run.apply(statement, args);
    };
    statement.get = (...args) => {
      check();
      return get.apply(statement, args);
    };
    statement.all = (...args) => {
      check();
      return all.apply(statement, args);
    };
    statement.iterate = function* (...args) {
      check();
      yield* iterate.apply(statement, args);
    };
    return statement;
  };
}
