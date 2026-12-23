import { readAssetSnapshot, type AssetSnapshot } from './projectAssets';
import { statSync } from 'node:fs';
import type Database from 'better-sqlite3';
import { editDigest, receiptContext, receiptOf, hasFieldDelivery } from './editReceipts';
import {
  hasIdentifierLedger,
  readNumberState,
  material,
  parseMaterialNumber,
} from './projectIdentifiers';
import { readAssetSensitivity } from './projectAssetSensitivity';
import { getProjectIdentity } from './projectIdentity';

type Db = InstanceType<typeof Database>;
export type ImportMethod = 'assets.import' | 'assets.reconnect' | 'exchange.importFile';
export interface ImportTicket {
  method: ImportMethod;
  projectId: string;
  operationId: string;
  library: string;
  fingerprint: string;
}
export type ImportOutcome =
  { status: 'pending' | 'unavailable' | 'conflict' } | { status: 'committed'; numbers: string[] };
export type OutcomeRequest =
  | { action: 'prepare'; method: ImportMethod; args: Record<string, unknown> }
  | { action: 'inspect'; ticket: ImportTicket };
const kindOf = (method: ImportMethod) =>
  method === 'exchange.importFile' ? 'annotationImport' : 'assets.import';

// A restored copy can have both the same project id and the same receipts.
function libraryIdentity(db: Db) {
  const file = statSync(
    (
      db.prepare("SELECT file FROM pragma_database_list WHERE name='main'").get() as {
        file: string;
      }
    ).file,
    { bigint: true },
  );
  return editDigest('import.library', {
    device: String(file.dev),
    inode: String(file.ino),
    created: String(file.birthtimeNs),
  });
}
function fingerprint(library: string, method: ImportMethod, operationId: string, digest: string) {
  return editDigest('import.check', { library, method, id: operationId, digest });
}
function stillApplied(db: Db, saved: AssetSnapshot) {
  const current = readAssetSnapshot(db, saved.asset.id);
  if (!current) return false;
  const binding = ['media_id', 'source_file_id', 'file_id', 'media_qualification_status'] as const;
  if (binding.some((key) => current.asset[key] !== saved.asset[key])) return false;
  const links = new Set(current.links.map((link) => link.id));
  return saved.links.every((link) => links.has(link.id));
}
export function prepareImportTicket(
  db: Db,
  ownerWindowId: number,
  method: ImportMethod,
  input: Record<string, unknown>,
): ImportTicket | null {
  if (!hasIdentifierLedger(db)) return null;
  const operationId = input.operationId;
  if (typeof operationId !== 'string' || operationId.trim() === '')
    throw Error('missing import operation id');
  const { projectId, digest } = receiptContext(
    db,
    kindOf(method),
    method === 'exchange.importFile' ? input : { ...input, ownerWindowId },
  );
  const library = libraryIdentity(db);
  return {
    projectId,
    method,
    operationId,
    library,
    fingerprint: fingerprint(library, method, operationId, digest),
  };
}

type Ref = { id: string; kind: Parameters<typeof material>[1]; serial: number };
// Foreign imports may create a source, a medium and a manuscript in the same transaction.
export function captureImportNumbers<T>(db: Db, write: () => T) {
  if (!hasIdentifierLedger(db)) return write();
  const before = db
    .prepare('SELECT kind,high_water FROM identifier_counters ORDER BY kind')
    .all() as { kind: string; high_water: number }[];
  const result = write();
  const issued = before.flatMap(
    ({ kind, high_water }) =>
      (kind === 'doc'
        ? db
            .prepare(
              "SELECT id,'doc' AS kind,serial FROM manuscripts WHERE serial>? ORDER BY serial",
            )
            .all(high_water)
        : db
            .prepare(
              'SELECT id,number_kind AS kind,serial FROM project_assets WHERE number_kind=? AND serial>? ORDER BY serial',
            )
            .all(kind, high_water)) as Ref[],
  );
  return { ...result, issued };
}
export function inspectImportTicket(db: Db, ticket: ImportTicket): ImportOutcome {
  const { method, projectId, operationId } = ticket;
  if (
    !hasIdentifierLedger(db) ||
    projectId !== getProjectIdentity(db)?.id ||
    libraryIdentity(db) !== ticket.library
  )
    return { status: 'pending' };
  if (hasFieldDelivery(db, operationId)) return { status: 'conflict' };
  const row = receiptOf(db, operationId);
  if (!row) return { status: 'pending' };
  if (row.project_id !== projectId || row.kind !== kindOf(method)) return { status: 'conflict' };
  if (row.digest === '0'.repeat(64) || row.result_json === 'null') return { status: 'unavailable' };
  if (fingerprint(ticket.library, method, operationId, row.digest) !== ticket.fingerprint)
    return { status: 'conflict' };
  const saved = JSON.parse(row.result_json) as {
    issued?: Ref[];
    asset?: AssetSnapshot['asset'];
    links?: AssetSnapshot['links'];
    assetId?: string;
  };
  if (
    method === 'assets.import' &&
    (!saved.asset || !saved.links || !stillApplied(db, { asset: saved.asset, links: saved.links }))
  )
    return { status: 'unavailable' };
  const refs =
    method === 'exchange.importFile'
      ? saved.issued
      : method === 'assets.import' &&
          saved.asset?.number_kind !== undefined &&
          saved.asset.serial !== undefined
        ? [{ ...saved.asset, kind: saved.asset.number_kind }]
        : method === 'assets.reconnect' && saved.assetId !== undefined
          ? [{ id: saved.assetId }]
          : undefined;
  if (!Array.isArray(refs)) return { status: 'unavailable' };
  const { shortCode } = readNumberState(db);
  const numbers: string[] = [];
  const protectedAssets = readAssetSensitivity(db);
  for (const ref of refs) {
    const doc = 'kind' in ref && ref.kind === 'doc';
    const current = (
      doc
        ? db.prepare(
            "SELECT 'doc' AS kind,serial FROM manuscripts WHERE id=? AND deleted_at IS NULL",
          )
        : db.prepare(
            'SELECT number_kind AS kind,serial FROM project_assets WHERE id=? AND deleted_at IS NULL',
          )
    ).get(ref.id) as Ref | undefined;
    if (
      !current ||
      (!doc && protectedAssets.has(ref.id)) ||
      ('kind' in ref && (ref.kind !== current.kind || ref.serial !== current.serial))
    )
      return { status: 'unavailable' };
    const number = material(shortCode, current.kind, current.serial).number;
    if (!parseMaterialNumber(number, shortCode)) return { status: 'unavailable' };
    numbers.push(number);
  }
  return { status: 'committed', numbers };
}
