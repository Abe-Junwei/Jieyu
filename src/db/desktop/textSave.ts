import { rejectDisabledUnitEdit } from './sourceAlignmentGuard';
import { createHash } from 'node:crypto';
import type Database from 'better-sqlite3';
import { readUnitTextBasis, sameTextBasis, type UnitTextBasis } from './unitTextIdentity';
import { readUnitTextBody, resolveUnitTextContext } from './unitTextLayers';

type SqliteDatabase = InstanceType<typeof Database>;

export interface UnitTextDraft extends UnitTextBasis {
  matchesCurrent?: boolean;
  unitId: string;
  textLayerId: string;
  rawInput: string;
  baseBody: string;
  provenanceJson: string | null;
  updatedAt: string;
}

export type TextSaveInspection = 'committed' | 'not-submitted' | 'conflict';

/** Receipts bind the slot, final text, complete captured basis and exact queued successor. */
export interface TextDraftBasis extends UnitTextBasis {
  rawInput?: string;
}
export function textSaveDigest(
  unitId: string,
  textLayerId: string,
  text: string,
  carry?: TextDraftBasis,
  replacement?: import('./textLanguageRanges').TextReplacement,
): string {
  const suffix =
    carry === undefined
      ? ''
      : `\ncarry\n${JSON.stringify([carry.baseTextId, carry.baseFormRevision, carry.baseRole, carry.baseLayerLanguageBasis, carry.basisNeedsReview, carry.baseBody, carry.rawInput ?? null])}`;
  return createHash('sha256')
    .update(
      `text\n${unitId}\n${textLayerId}\n${text}${suffix}${replacement === undefined ? '' : `\nreplacement\n${JSON.stringify([replacement.start, replacement.end, replacement.text])}`}`,
    )
    .digest('hex');
}

/** Advance only the exact newer local draft declared by this queued save; never rebase other writers. */
export function carryUnitTextDraft(
  db: SqliteDatabase,
  unitId: string,
  layerId: string,
  text: string,
  carry: TextDraftBasis | undefined,
): void {
  if (carry?.rawInput === undefined) return;
  const current = readUnitTextDraft(db, unitId, layerId);
  const next = readUnitTextBasis(db, unitId, layerId);
  if (next.baseBody !== text) throw new Error('queued draft changed');
  if (current === null && carry.rawInput === carry.baseBody) {
    if (carry.rawInput !== text)
      writeUnitTextDraft(db, {
        ...next,
        unitId,
        textLayerId: layerId,
        rawInput: carry.rawInput,
        provenanceJson: null,
        updatedAt: new Date().toISOString(),
      });
    return;
  }
  if (!current || current.rawInput !== carry.rawInput || !sameTextBasis(current, carry))
    throw new Error('queued draft changed');
  writeUnitTextDraft(db, { ...current, ...next });
}

/** Call inside the text-save transaction. A matching receipt is a replay; a different digest conflicts. */
export function claimTextSaveReceipt(
  db: SqliteDatabase,
  operationId: string,
  digest: string,
): 'fresh' | 'replay' {
  const row = db
    .prepare('SELECT digest FROM text_save_receipts WHERE operation_id = ?')
    .get(operationId) as { digest: string } | undefined;
  if (row === undefined) return 'fresh';
  if (row.digest !== digest) throw new Error('operation id conflict');
  return 'replay';
}

/** Call inside the same transaction as the text write. Drops a draft only when it is the text just saved. */
export function finishTextSave(
  db: SqliteDatabase,
  input: {
    operationId: string;
    digest: string;
    unitId: string;
    textLayerId: string;
    text: string;
    basis?: UnitTextBasis | undefined;
  },
): void {
  db.prepare(
    `INSERT INTO text_save_receipts (operation_id, digest, unit_id, layer_id, committed_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(input.operationId, input.digest, input.unitId, input.textLayerId, new Date().toISOString());
  consumeMatchingTextDraft(db, input.unitId, input.textLayerId, input.text, input.basis);
}

/** Unreceipted internal saves consume only the exact draft that was just saved, too. */
export function consumeMatchingTextDraft(
  db: SqliteDatabase,
  unitId: string,
  textLayerId: string,
  text: string,
  basis?: UnitTextBasis,
): void {
  const draft = readUnitTextDraft(db, unitId, textLayerId);
  if (!basis || !draft || draft.rawInput !== text || !sameTextBasis(draft, basis)) return;
  db.prepare('DELETE FROM unit_text_drafts WHERE unit_id=? AND layer_id=?').run(
    unitId,
    textLayerId,
  );
}

export function inspectUnitTextSave(
  db: SqliteDatabase,
  operationId: string,
  digest: string,
): TextSaveInspection {
  const row = db
    .prepare('SELECT digest FROM text_save_receipts WHERE operation_id = ?')
    .get(operationId) as { digest: string } | undefined;
  if (row === undefined) return 'not-submitted';
  return row.digest === digest ? 'committed' : 'conflict';
}

/** Also used by history: restore old facts verbatim, never fabricate a fresh basis. */
export function writeUnitTextDraft(db: SqliteDatabase, draft: UnitTextDraft): void {
  db.prepare(
    `INSERT INTO unit_text_drafts(
    unit_id,layer_id,raw_input,base_body,base_text_id,base_form_revision,
    base_layer_language_basis,base_role,basis_needs_review,provenance_json,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(unit_id,layer_id) DO UPDATE SET
    raw_input=excluded.raw_input,base_body=excluded.base_body,base_text_id=excluded.base_text_id,
    base_form_revision=excluded.base_form_revision,base_layer_language_basis=excluded.base_layer_language_basis,
    base_role=excluded.base_role,basis_needs_review=excluded.basis_needs_review,
    provenance_json=excluded.provenance_json,updated_at=excluded.updated_at`,
  ).run(
    draft.unitId,
    draft.textLayerId,
    draft.rawInput,
    draft.baseBody,
    draft.baseTextId,
    draft.baseFormRevision,
    draft.baseLayerLanguageBasis,
    draft.baseRole,
    Number(draft.basisNeedsReview),
    draft.provenanceJson,
    draft.updatedAt,
  );
}
export function putUnitTextDraft(
  db: SqliteDatabase,
  input: UnitTextBasis & {
    unitId: string;
    textLayerId?: string;
    rawInput: string;
    provenanceJson?: string | null;
  },
): UnitTextDraft | null {
  return db.transaction(() => {
    rejectDisabledUnitEdit(db, input.unitId);
    const context = resolveUnitTextContext(db, input.unitId, input.textLayerId);
    const prior = readUnitTextDraft(db, input.unitId, context.textLayerId);
    // Updating input is allowed for a stale draft only with its unchanged original facts.
    const current = readUnitTextBasis(db, input.unitId, context.textLayerId);
    if (!sameTextBasis(input, current) && (!prior || !sameStoredBasis(input, prior)))
      throw new Error('text draft conflicts');
    if (prior && !sameStoredBasis(prior, input)) throw new Error('text draft conflicts');
    if (input.rawInput === input.baseBody) {
      db.prepare('DELETE FROM unit_text_drafts WHERE unit_id=? AND layer_id=?').run(
        input.unitId,
        context.textLayerId,
      );
      return null;
    }
    const draft: UnitTextDraft = {
      ...input,
      textLayerId: context.textLayerId,
      provenanceJson:
        input.provenanceJson ?? (prior?.rawInput === input.rawInput ? prior.provenanceJson : null),
      updatedAt: new Date().toISOString(),
    };
    writeUnitTextDraft(db, draft);
    return readUnitTextDraft(db, input.unitId, context.textLayerId);
  })();
}
function sameStoredBasis(a: UnitTextBasis, b: UnitTextBasis): boolean {
  return (
    a.basisNeedsReview === b.basisNeedsReview &&
    sameTextBasis({ ...a, basisNeedsReview: false }, { ...b, basisNeedsReview: false })
  );
}
export function readUnitTextDraft(
  db: SqliteDatabase,
  unitId: string,
  textLayerId?: string,
): UnitTextDraft | null {
  const context = resolveUnitTextContext(db, unitId, textLayerId);
  const row = db
    .prepare(
      `SELECT unit_id AS unitId,layer_id AS textLayerId,raw_input AS rawInput,
    base_body AS baseBody,base_text_id AS baseTextId,base_form_revision AS baseFormRevision,
    base_layer_language_basis AS baseLayerLanguageBasis,base_role AS baseRole,
    basis_needs_review AS basisNeedsReview,provenance_json AS provenanceJson,updated_at AS updatedAt
    FROM unit_text_drafts WHERE unit_id=? AND layer_id=?`,
    )
    .get(unitId, context.textLayerId) as
    (Omit<UnitTextDraft, 'basisNeedsReview'> & { basisNeedsReview: number }) | undefined;
  if (!row) return null;
  const draft = { ...row, basisNeedsReview: row.basisNeedsReview === 1 };
  const exists = readUnitTextBody(db, context).id !== null;
  return {
    ...draft,
    matchesCurrent:
      exists && sameTextBasis(draft, readUnitTextBasis(db, unitId, context.textLayerId)),
  };
}

export function discardUnitTextDraft(
  db: SqliteDatabase,
  unitId: string,
  textLayerId?: string,
): void {
  rejectDisabledUnitEdit(db, unitId);
  const context = resolveUnitTextContext(db, unitId, textLayerId);
  db.prepare('DELETE FROM unit_text_drafts WHERE unit_id = ? AND layer_id = ?').run(
    unitId,
    context.textLayerId,
  );
}
