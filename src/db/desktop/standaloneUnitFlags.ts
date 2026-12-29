import type Database from 'better-sqlite3';
import { z } from 'zod';
import { publicIdentifier } from './formalText';
import { desktopOperations } from './operationContract';
import { withEditReceipt } from './editReceipts';
import { getUnit, type Unit } from './units';
import { getLayer } from './layers';
import { resolveUnitTextContext } from './unitTextLayers';
import { rejectPendingLayerEdit } from './sourceAlignmentGuard';
import { participantRestricted } from './participantRead';
import { readProfile } from './speakers';
import { setUnitCertainty } from './unitCertainty';
import { setUnitsProcessing } from './unitProcessing';

type Db = InstanceType<typeof Database>;
const id = z.string().regex(publicIdentifier);
const scope = { projectId: id, layerId: id, operationId: id };
const unitIds = z
  .array(id)
  .min(1)
  .refine((ids) => new Set(ids).size === ids.length)
  .meta({ uniqueItems: true });
const certainty = z.enum(['not_understood', 'uncertain', 'certain']).nullable();
const row = { unitId: id, changed: z.boolean(), createsEmptyText: z.boolean() };
const skipPreview = {
  manuscriptId: id,
  layerId: id,
  changes: z.array(z.strictObject({ ...row, before: z.boolean(), after: z.boolean() })).min(1),
};
const certaintyPreview = {
  manuscriptId: id,
  layerId: id,
  textLayerId: id,
  changes: z.array(z.strictObject({ ...row, before: certainty, after: certainty })).min(1),
};
export const unitFlagWrites = [
  {
    command: 'units.setSkipProcessing',
    id: 'cli.skipUnit',
    schema: z.strictObject({ ...scope, unitId: id, skip: z.boolean() }),
    preview: skipPreview,
    example: { layerId: 'unit-layer', unitId: 'unit-a', skip: true },
  },
  {
    command: 'units.setManySkipProcessing',
    id: 'cli.skipUnits',
    schema: z.strictObject({ ...scope, unitIds, skip: z.boolean() }),
    preview: skipPreview,
    example: { layerId: 'unit-layer', unitIds: ['unit-a', 'unit-b'], skip: true },
  },
  {
    command: 'units.setCertainty',
    id: 'cli.unitCertainty',
    schema: z.strictObject({ ...scope, unitIds, textLayerId: id, value: certainty }),
    preview: certaintyPreview,
    example: {
      layerId: 'unit-layer',
      unitIds: ['unit-a'],
      textLayerId: 'unit-layer',
      value: 'uncertain',
    },
  },
] as const;
export type UnitFlagWrite = (typeof unitFlagWrites)[number];

export function checkedUnitFlag(method: UnitFlagWrite['command'], request: unknown) {
  const contract = desktopOperations[method];
  const access = contract.standaloneWrite;
  if (
    access?.method !== method ||
    access.preview !== 'required' ||
    access.operationId !== 'required'
  )
    throw Error();
  // layerId constrains the CLI target. Only the desktop payload participates in the shared receipt.
  const { projectId, layerId, ...input } = unitFlagWrites
    .find((spec) => spec.command === method)!
    .schema.parse(request);
  contract.check(input);
  const kind = access.receipt;
  if (kind === 'skip' && 'unitId' in input)
    return { projectId, layerId, input, kind, method } as const;
  if (kind === 'skipMany' && 'unitIds' in input && 'skip' in input)
    return { projectId, layerId, input, kind, method } as const;
  if (kind === 'certainty' && 'value' in input)
    return { projectId, layerId, input, kind, method } as const;
  throw Error();
}
export type UnitFlagAction = ReturnType<typeof checkedUnitFlag>;
function targets({ input }: UnitFlagAction) {
  return 'unitId' in input ? [input.unitId] : input.unitIds;
}

function textLayer(db: Db, layerId: string) {
  const layer = getLayer(db, layerId);
  if (
    !layer ||
    layer.modality !== 'text' ||
    (layer.contentType !== 'transcription' && layer.contentType !== 'translation')
  )
    throw Error();
  return layer;
}

export function unitFlagPreview(db: Db, action: UnitFlagAction) {
  const { layerId, input } = action;
  const manuscriptId = id.parse(textLayer(db, layerId).manuscriptId);
  rejectPendingLayerEdit(db, layerId);
  const textLayerId = 'textLayerId' in input ? input.textLayerId : layerId;
  if (textLayerId !== layerId && textLayer(db, textLayerId).manuscriptId !== manuscriptId)
    throw Error();
  const read = checkedReader(db, layerId, textLayerId, manuscriptId);
  const changes = targets(action).map((unitId) => {
    const unit = read(unitId);
    const before = 'skip' in input ? unit.skipProcessing : (unit.selfCertainty ?? null);
    const after = 'skip' in input ? input.skip : input.value;
    return {
      unitId,
      before,
      after,
      changed: before !== after,
      createsEmptyText: 'value' in input && unit.textId === null && input.value !== null,
    };
  });
  return { manuscriptId, layerId, ...('value' in input ? { textLayerId } : {}), changes };
}

export function saveUnitFlag(db: Db, action: UnitFlagAction) {
  const { kind, input } = action;
  const preview = unitFlagPreview(db, action);
  return withEditReceipt<Unit | Unit[]>(
    db,
    {
      operationId: input.operationId,
      kind,
      payload: input,
      manuscriptId: () => preview.manuscriptId,
    },
    () => {
      if (kind !== 'certainty') {
        const { units } = setUnitsProcessing(db, { unitIds: targets(action), skip: input.skip });
        return kind === 'skip' ? units[0]! : units;
      }
      // Avoid touching timestamps on already matching texts. Receipts still cover the complete set, in order.
      const changed = preview.changes.filter((row) => row.changed).map((row) => row.unitId);
      if (changed.length > 0) setUnitCertainty(db, { ...input, unitIds: changed });
      return input.unitIds.map((unitId) => {
        const unit = getUnit(db, unitId, input.textLayerId);
        if (!unit || unit.selfCertainty !== input.value) throw Error();
        return unit;
      });
    },
  );
}

export function unitFlagReceiptIds(action: UnitFlagAction, result: unknown): string[] | undefined {
  const expected = targets(action);
  const rows = action.kind === 'skip' ? [result] : result;
  if (!Array.isArray(rows) || rows.length !== expected.length) return;
  const { input } = action;
  for (const [index, row] of rows.entries()) {
    if (row?.id !== expected[index] || row.layerId !== action.layerId) return;
    if ('value' in input) {
      if (row.textLayerId !== input.textLayerId || row.selfCertainty !== input.value) return;
    } else if (row.skipProcessing !== input.skip) return;
  }
  return expected;
}

export function checkedTextUnit(db: Db, unitId: string, textLayerId?: string) {
  const { unitLayerId: layerId } = resolveUnitTextContext(db, unitId, textLayerId);
  textLayerId ??= layerId;
  const manuscriptId = id.parse(textLayer(db, layerId).manuscriptId);
  rejectPendingLayerEdit(db, layerId);
  if (textLayerId !== layerId && textLayer(db, textLayerId).manuscriptId !== manuscriptId)
    throw Error();
  const unit = checkedReader(db, layerId, textLayerId, manuscriptId)(unitId);
  return { unit, manuscriptId, layerId: id.parse(layerId) };
}
function checkedReader(db: Db, layerId: string, textLayerId: string, manuscriptId: string) {
  const dirty = db.prepare(
    'SELECT 1 FROM unit_text_drafts WHERE unit_id=? UNION ALL SELECT 1 FROM unit_time_drafts WHERE unit_id=? LIMIT 1',
  );
  const checkedPeople = new Set<string>();
  return (unitId: string) => {
    const context = resolveUnitTextContext(db, unitId, textLayerId);
    if (
      context.unitLayerId !== layerId ||
      context.manuscriptId !== manuscriptId ||
      dirty.get(unitId, unitId) !== undefined
    )
      throw Error();
    const unit = getUnit(db, unitId, textLayerId);
    if (!unit) throw Error();
    for (const personId of [unit.speakerId, ...(unit.recipientIds ?? [])]) {
      if (personId === null || checkedPeople.has(personId)) continue;
      const person = readProfile(db, personId);
      if (
        !person ||
        participantRestricted(person) ||
        (person.consentStatus !== null && person.consentStatus !== 'granted')
      )
        throw Error();
      checkedPeople.add(personId);
    }
    return unit;
  };
}
