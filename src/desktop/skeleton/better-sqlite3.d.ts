declare module 'better-sqlite3' {
  export interface RunResult {
    changes: number;
    lastInsertRowid: number | bigint;
  }

  export interface Statement {
    readonly readonly: boolean;
    run(...params: unknown[]): RunResult;
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
    iterate(...params: unknown[]): IterableIterator<unknown>;
  }

  export interface Database {
    readonly inTransaction: boolean;
    exec(source: string): this;
    prepare(source: string): Statement;
    pragma(source: string, options?: { simple?: boolean }): unknown;
    backup(destinationFile: string): Promise<{ totalPages: number; remainingPages: number }>;
    transaction<F extends (...args: never[]) => unknown>(fn: F): F;
    close(): void;
  }

  interface DatabaseOptions {
    readonly?: boolean;
    fileMustExist?: boolean;
  }

  interface DatabaseConstructor {
    new (filename: string, options?: DatabaseOptions): Database;
  }

  const Database: DatabaseConstructor;
  export default Database;
}
