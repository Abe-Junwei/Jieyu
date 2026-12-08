import type Database from 'better-sqlite3';
import type { RemovedUnit } from './unitSpan';
import { decodeUnitGrammar, writeUnitRecordFields, type UnitRecordValues } from './unitRecords';

type Db = InstanceType<typeof Database>;
type Field = keyof UnitRecordValues;
type Value = UnitRecordValues[Field];
interface RecordField {
  layerId: string | null;
  field: Field;
}
export interface SplitRecordField extends RecordField {
  unitId: string;
  value: string | true;
}
export interface SplitRecordChoice extends Omit<SplitRecordField, 'value'> {
  side: 'left' | 'right' | 'both';
}
export interface MergeRecordConflict extends RecordField {
  sources: { unitId: string; value: Value }[];
}
export interface MergeRecordChoice extends RecordField {
  value: Value;
}

function layerValues(
  text:
    Pick<RemovedUnit['texts'][number], 'ungrammatical' | 'actual_form' | 'target_form'> | undefined,
) {
  return {
    ungrammatical: decodeUnitGrammar(text?.ungrammatical),
    actualForm: text?.actual_form ?? null,
    targetForm: text?.target_form ?? null,
  };
}

export function splitRecordFields(source: {
  unit: Pick<RemovedUnit['unit'], 'id' | 'addressee'>;
  texts: Pick<
    RemovedUnit['texts'][number],
    'layer_id' | 'ungrammatical' | 'actual_form' | 'target_form'
  >[];
}): SplitRecordField[] {
  const { id: unitId, addressee } = source.unit;
  const fields: SplitRecordField[] = [];
  if (addressee !== null)
    fields.push({ unitId, layerId: null, field: 'addressee', value: addressee });
  for (const text of source.texts) {
    for (const field of ['ungrammatical', 'actualForm', 'targetForm'] as const) {
      const value = layerValues(text)[field];
      if (value !== null && value !== false)
        fields.push({ unitId, layerId: text.layer_id, field, value });
    }
  }
  return fields;
}

function fieldKey(info: RecordField): string {
  return JSON.stringify([info.layerId, info.field]);
}

export function writeSplitRecords(
  db: Db,
  source: RemovedUnit,
  left: string,
  right: string,
  choices: SplitRecordChoice[],
  textId: (unitId: string, layerId: string, role: string) => string,
): void {
  const requested = choices.filter((item) => item.unitId === source.unit.id);
  const fields = splitRecordFields(source);
  const byKey = new Map(requested.map((item) => [fieldKey(item), item.side]));
  if (
    requested.length !== fields.length ||
    byKey.size !== fields.length ||
    fields.some((item) => !byKey.has(fieldKey(item)))
  ) {
    throw new Error('split record choices are incomplete');
  }
  for (const field of fields) {
    const side = byKey.get(fieldKey(field));
    writeUnitRecordFields(
      db,
      left,
      field.layerId,
      {
        [field.field]: side === 'right' ? emptyValue(field.field) : field.value,
      },
      textId,
    );
    writeUnitRecordFields(
      db,
      right,
      field.layerId,
      {
        [field.field]: side === 'left' ? emptyValue(field.field) : field.value,
      },
      textId,
    );
  }
}

function emptyValue(field: Field): Value {
  return field === 'ungrammatical' ? false : null;
}

function mergeFields(sources: readonly RemovedUnit[]): MergeRecordConflict[] {
  const fields: MergeRecordConflict[] = [
    {
      layerId: null,
      field: 'addressee',
      sources: sources.map(({ unit }) => ({ unitId: unit.id, value: unit.addressee })),
    },
  ];
  const ids = new Set(sources.flatMap((source) => source.texts.map((text) => text.layer_id)));
  for (const layerId of [...ids].sort()) {
    for (const field of ['ungrammatical', 'actualForm', 'targetForm'] as const) {
      fields.push({
        layerId,
        field,
        sources: sources.map(({ unit, texts }) => ({
          unitId: unit.id,
          value: layerValues(texts.find((text) => text.layer_id === layerId))[field],
        })),
      });
    }
  }
  return fields;
}

function conflicting(field: MergeRecordConflict): boolean {
  return field.sources.some(({ value }) => value !== field.sources[0]?.value);
}

export function describeMergeRecords(sources: readonly RemovedUnit[]) {
  const fields = mergeFields(sources).filter(({ field, sources: values }) =>
    values.some(({ value }) => value !== emptyValue(field)),
  );
  return {
    recordCount: fields.length,
    recordConflicts: fields.filter(conflicting),
  };
}

export function writeMergeRecords(
  db: Db,
  newId: string,
  sources: readonly RemovedUnit[],
  choices: MergeRecordChoice[],
): void {
  const fields = mergeFields(sources);
  const conflicts = fields.filter(conflicting);
  const byKey = new Map(choices.map((item) => [fieldKey(item), item.value]));
  if (
    choices.length !== conflicts.length ||
    byKey.size !== conflicts.length ||
    conflicts.some((item) => !byKey.has(fieldKey(item)))
  ) {
    throw new Error('merge record choices are incomplete');
  }
  for (const field of fields) {
    if (field.sources.every(({ value }) => value === emptyValue(field.field))) continue;
    const choice = byKey.get(fieldKey(field));
    const value = choice === undefined ? field.sources[0]?.value : choice;
    if (value !== undefined)
      writeUnitRecordFields(db, newId, field.layerId, { [field.field]: value });
  }
}
