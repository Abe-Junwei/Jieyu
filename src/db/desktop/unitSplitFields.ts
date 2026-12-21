import type Database from 'better-sqlite3';
import {
  assertDefinitionValue,
  requireDefinition,
  type CustomFieldDefinition,
} from './customFields';

type Db = InstanceType<typeof Database>;

function refersToRemoved(value: unknown, removed: ReadonlySet<string>): boolean {
  if (Array.isArray(value)) return value.some((ref) => refersToRemoved(ref, removed));
  if (value === null || typeof value !== 'object') return false;
  const ref = value as { targetType: string; targetId: string; unitId?: string };
  return ref.targetType === 'unit'
    ? removed.has(ref.targetId)
    : ref.unitId !== undefined && removed.has(ref.unitId);
}

export function splitFieldPlan(db: Db, splitIds: string[]) {
  const ids = db
    .prepare(
      "SELECT id FROM custom_field_definitions WHERE target_type='unit' AND required=1 ORDER BY sort_order,id",
    )
    .all() as { id: string }[];
  const removed = new Set(splitIds);
  const definitions = ids.map(({ id }) => requireDefinition(db, id));
  const missing: CustomFieldDefinition[] = [];
  const defaults: Record<string, unknown> = {};
  for (const field of definitions) {
    if (
      field.defaultValue !== undefined &&
      !(field.fieldType === 'ref' && refersToRemoved(field.defaultValue, removed))
    ) {
      try {
        assertDefinitionValue(
          db,
          field,
          field.options.map((o) => o.id),
          field.defaultValue,
        );
        defaults[field.id] = field.defaultValue;
        continue;
      } catch (error) {
        // A reference default may outlive the project object it pointed to.
        if (field.fieldType !== 'ref') throw error;
      }
    }
    missing.push(field);
  }
  return { definitions, missing, defaults };
}

export function rightValues(
  db: Db,
  splitIds: string[],
  supplied: Record<string, Record<string, unknown>> | undefined,
) {
  const plan = splitFieldPlan(db, splitIds);
  const targets = new Set(splitIds);
  if (supplied && Object.keys(supplied).some((id) => !targets.has(id)))
    throw Error('split base changed');
  return Object.fromEntries(
    splitIds.map((unitId) => {
      const values = supplied && Object.hasOwn(supplied, unitId) ? (supplied[unitId] ?? {}) : {};
      if (Object.keys(values).some((id) => !plan.missing.some((field) => field.id === id)))
        throw Error('split base changed');
      for (const field of plan.missing) {
        if (!Object.hasOwn(values, field.id)) throw Error('unit is missing a required field');
        assertDefinitionValue(
          db,
          field,
          field.options.map((o) => o.id),
          values[field.id],
        );
      }
      return [unitId, { ...plan.defaults, ...values }] as const;
    }),
  );
}
