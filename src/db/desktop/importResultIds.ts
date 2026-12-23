import type Database from 'better-sqlite3';

type Db = InstanceType<typeof Database>;
export type ImportRef = { kind: 'asset' | 'manuscript' | 'lexeme'; id: string };

// Only observe explicit registration calls within one synchronous import transaction.
// Do not scan the library, rely on insertion order, or infer ownership from filenames.
const collectors = new WeakMap<Db, ImportRef[]>();
export function recordImportedObject(db: Db, kind: ImportRef['kind'], id: string) {
  collectors.get(db)?.push({ kind, id });
}
export function captureImportObjects<T>(db: Db, refs: ImportRef[], write: () => T): T {
  if (collectors.has(db)) throw Error('nested foreign import');
  collectors.set(db, refs);
  try {
    return write();
  } finally {
    collectors.delete(db);
  }
}
