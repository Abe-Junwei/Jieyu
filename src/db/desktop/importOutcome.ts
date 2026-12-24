import { readAssetSnapshot, type AssetSnapshot } from './projectAssets';
import { statSync } from 'node:fs';
import type Database from 'better-sqlite3';
import { editDigest, receiptContext, receiptOf, hasFieldDelivery } from './editReceipts';
import { requireAssetCandidate, type AssetScope } from './projectAssetCandidates';
import { previewExchangePath, checkImportSource } from '../../desktop/exchangePathGrant';
import { foreignImportSnapshot } from './foreignImport';
import type { ImportPeople } from './annotationParticipants';
import type { ImportRef } from './importResultIds';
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
  | { status: 'pending' | 'unavailable' | 'conflict' | 'wrong-library' | 'not-found' }
  | { status: 'committed'; items: (ImportRef & { name: string })[] };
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

// A ticket is distinct from a direct receipt replay. The latter still requires the
// exact same window/candidate or grant and must never reauthorize another write.
export function assetImportDigest(db: Db, scope: AssetScope, input: Record<string, unknown>) {
  const { candidateId, ...request } = input;
  const candidate = requireAssetCandidate(scope, String(candidateId));
  return receiptContext(db, 'assets.import', {
    ...request,
    content: candidate.digest,
    mimeType: candidate.mimeType,
  }).digest;
}
function foreignTicketSource(db: Db, sessionId: string, input: Record<string, unknown>) {
  const { grantId, rolesGrantId, participants, ...request } = input;
  const file = previewExchangePath(sessionId, String(grantId), 'import');
  const snapshot = foreignImportSnapshot({
    file,
    ...(rolesGrantId === undefined
      ? {}
      : { roles: previewExchangePath(sessionId, String(rolesGrantId), 'import-roles') }),
  });
  checkImportSource(sessionId, String(grantId), editDigest('import.source', snapshot.evidence));
  // Preview basis and revisions embed the temporary grant; bindPeople still checks both.
  const choices = (participants as ImportPeople | undefined)?.choices.map((c) =>
    'existing' in c ? { source: c.source, existing: c.existing } : c,
  );
  const digest = receiptContext(db, 'annotationImport', {
    ...request,
    choices,
    evidence: snapshot.evidence,
  }).digest;
  return { snapshot, digest };
}

type Stored = {
  _importDigest?: string;
  _importObjects?: ImportRef[];
  asset?: AssetSnapshot['asset'];
  links?: AssetSnapshot['links'];
  assetId?: string;
};
// An unconfirmed request may still be submitted by its original window. Never
// infer failure from absence alone, even if this connection has been closed.
// This cache only describes outstanding work; evictions must never authorize a write.
const prepared = new WeakMap<Db, Set<string>>();
export function confirmForeignSource(
  db: Db,
  sessionId: string,
  input: Record<string, unknown>,
  expected?: string,
) {
  const source = foreignTicketSource(db, sessionId, input);
  if (
    expected !== undefined &&
    expected !==
      fingerprint(
        libraryIdentity(db),
        'exchange.importFile',
        String(input.operationId),
        source.digest,
      )
  )
    throw Error('import source changed');
  return source;
}
export function prepareImportTicket(
  db: Db,
  scope: AssetScope,
  method: ImportMethod,
  input: Record<string, unknown>,
): ImportTicket {
  const operationId = input.operationId;
  if (typeof operationId !== 'string' || operationId.trim() === '')
    throw Error('missing import operation id');
  const kind = kindOf(method);
  const replay = receiptContext(
    db,
    kind,
    method === 'exchange.importFile' ? input : { ...input, ownerWindowId: scope.ownerId },
  );
  const row = receiptOf(db, operationId);
  const saved =
    row?.kind === kind && row.project_id === replay.projectId && row.digest === replay.digest
      ? (JSON.parse(row.result_json) as Stored | null)
      : null;
  const digest =
    saved?._importDigest ??
    (method === 'exchange.importFile'
      ? foreignTicketSource(db, scope.sessionId, input).digest
      : assetImportDigest(db, scope, input));
  const library = libraryIdentity(db);
  const ticket = {
    projectId: replay.projectId,
    method,
    operationId,
    library,
    fingerprint: fingerprint(library, method, operationId, digest),
  };
  if (!row) {
    const pending = prepared.get(db) ?? new Set<string>();
    if (pending.size >= 512) pending.delete(pending.keys().next().value!);
    pending.add(ticket.fingerprint);
    prepared.set(db, pending);
  }
  return ticket;
}
export function inspectImportTicket(db: Db, ticket: ImportTicket): ImportOutcome {
  const { method, projectId, operationId } = ticket;
  if (projectId !== getProjectIdentity(db)?.id || libraryIdentity(db) !== ticket.library)
    return { status: 'wrong-library' };
  if (hasFieldDelivery(db, operationId)) return { status: 'conflict' };
  const row = receiptOf(db, operationId);
  if (!row)
    return { status: prepared.get(db)?.has(ticket.fingerprint) === true ? 'pending' : 'not-found' };
  if (row.project_id !== projectId || row.kind !== kindOf(method)) return { status: 'conflict' };
  if (row.digest === '0'.repeat(64) || row.result_json === 'null') return { status: 'unavailable' };
  const saved = JSON.parse(row.result_json) as Stored;
  if (typeof saved._importDigest !== 'string') return { status: 'unavailable' };
  if (fingerprint(ticket.library, method, operationId, saved._importDigest) !== ticket.fingerprint)
    return { status: 'conflict' };
  let refs: ImportRef[];
  if (method === 'exchange.importFile') {
    if (!Array.isArray(saved._importObjects)) return { status: 'unavailable' };
    refs = saved._importObjects;
  } else if (method === 'assets.import') {
    if (
      !saved.asset ||
      !saved.links ||
      !stillApplied(db, { asset: saved.asset, links: saved.links })
    )
      return { status: 'unavailable' };
    refs = [{ kind: 'asset', id: saved.asset.id }];
  } else {
    if (typeof saved.assetId !== 'string') return { status: 'unavailable' };
    refs = [{ kind: 'asset', id: saved.assetId }];
  }
  const protectedAssets = readAssetSensitivity(db);
  const items: (ImportRef & { name: string })[] = [];
  const doc = db.prepare(
    "SELECT json_extract(title_json,'$.und') AS name FROM manuscripts WHERE id=? AND deleted_at IS NULL",
  );
  const asset = db.prepare(
    'SELECT display_name AS name FROM project_assets WHERE id=? AND deleted_at IS NULL',
  );
  const entry = db.prepare(
    "SELECT json_extract(entry_json,'$.headword') AS name FROM lexemes WHERE id=? AND kind='entry' AND (access_rights IS NULL OR access_rights='open')",
  );
  if (refs.length === 0) return { status: 'unavailable' };
  for (const { id, kind } of refs) {
    if (
      typeof id !== 'string' ||
      (kind !== 'manuscript' && kind !== 'asset' && kind !== 'lexeme') ||
      (kind === 'asset' && protectedAssets.has(id))
    )
      return { status: 'unavailable' };
    const current = (kind === 'manuscript' ? doc : kind === 'lexeme' ? entry : asset).get(id) as
      { name: string } | undefined;
    if (typeof current?.name !== 'string' || current.name === '') return { status: 'unavailable' };
    items.push({ kind, id, name: current.name });
  }
  return { status: 'committed', items };
}
