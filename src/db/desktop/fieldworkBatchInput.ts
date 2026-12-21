import type {
  BatchAction,
  BatchBasis,
  BatchInput,
  BatchKind,
  BatchSelection,
} from './fieldworkBatchTypes';
import type { MaterialPerson } from './materialTypes';

export class BatchError extends Error {
  constructor(
    readonly code: string,
    readonly fieldPath: string,
    readonly target?: import('./materialTypes').MaterialTarget,
  ) {
    super(JSON.stringify({ code, fieldPath, target }));
    this.name = 'BatchError';
  }
}
function invalid(): never {
  throw new BatchError('INVALID_PATCH', 'input');
}
function record(value: unknown, keys?: readonly string[]): Record<string, unknown> {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) ||
    (keys && Object.keys(value).some((k) => !keys.includes(k)))
  )
    invalid();
  return value as Record<string, unknown>;
}
function id(value: unknown) {
  return typeof value === 'string' &&
    value.trim() !== '' &&
    value.trim() === value &&
    !value.includes('\0')
    ? value
    : invalid();
}
function kind(value: unknown): BatchKind {
  return value === 'asset' || value === 'manuscript' ? value : invalid();
}
function revision(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : invalid();
}
function array(value: unknown): unknown[] {
  if (!Array.isArray(value) || Object.keys(value).length !== value.length) invalid();
  return Array.from(value);
}
function ids(value: unknown) {
  return [...new Set(array(value).map(id))].sort();
}
export function checkBatchSelection(raw: unknown): BatchSelection {
  const input = record(raw, ['projectId', 'kind', 'ids']);
  const selected = ids(input.ids);
  if (selected.length === 0) invalid();
  return { projectId: id(input.projectId), kind: kind(input.kind), ids: selected };
}
function targets(raw: unknown) {
  const map = new Map<string, BatchBasis>();
  for (const value of array(raw)) {
    const item = record(value, ['id', 'expectedRevision', 'expectedGeneration']);
    const basis = {
      id: id(item.id),
      expectedRevision: revision(item.expectedRevision),
      expectedGeneration: revision(item.expectedGeneration),
    };
    const prev = map.get(basis.id);
    if (
      prev &&
      (prev.expectedRevision !== basis.expectedRevision ||
        prev.expectedGeneration !== basis.expectedGeneration)
    )
      invalid();
    map.set(basis.id, basis);
  }
  if (map.size === 0) invalid();
  return [...map.keys()].sort().map((key) => map.get(key)!);
}
function people(values: unknown[], replace: boolean): MaterialPerson[] {
  const merged = new Map<string, Set<string>>();
  for (const raw of values) {
    const item = record(raw, ['personId', 'roles']);
    const personId = id(item.personId);
    const roles = merged.get(personId) ?? new Set<string>();
    if (replace || Object.prototype.hasOwnProperty.call(item, 'roles'))
      for (const role of ids(item.roles)) roles.add(role);
    merged.set(personId, roles);
  }
  return [...merged.keys()]
    .sort()
    .map((personId) => ({ personId, roles: [...merged.get(personId)!].sort() }));
}
function action<T>(
  raw: unknown,
  parse: (values: unknown[], replace: boolean) => T[],
): BatchAction<T> | undefined {
  const row = record(raw, ['action', 'values']);
  if (row.action === 'keep' && !Object.prototype.hasOwnProperty.call(row, 'values'))
    return undefined;
  if (row.action !== 'add' && row.action !== 'replace') invalid();
  const values = parse(array(row.values), row.action === 'replace');
  if (values.length === 0) invalid();
  return { action: row.action, values };
}
export function checkBatchInput(raw: unknown): BatchInput {
  const input = record(raw, [
    'projectId',
    'operationId',
    'targets',
    'kind',
    'termRevisions',
    'patch',
  ]);
  const patch: BatchInput['patch'] = {};
  const fields = record(input.patch, ['people', 'genres', 'keywords']);
  const used = new Set<string>();
  if (Object.prototype.hasOwnProperty.call(fields, 'people')) {
    const change = action(fields.people, people);
    if (change && change.action !== 'keep') {
      patch.people = change;
      for (const person of change.values) for (const role of person.roles) used.add(role);
    }
  }
  for (const key of ['genres', 'keywords'] as const) {
    if (!Object.prototype.hasOwnProperty.call(fields, key)) continue;
    const change = action(fields[key], ids);
    if (change && change.action !== 'keep') {
      patch[key] = change;
      for (const term of change.values) used.add(term);
    }
  }
  const versions = record(input.termRevisions);
  if (Object.keys(versions).length !== used.size) invalid();
  const termRevisions = Object.fromEntries(
    [...used]
      .sort()
      .map((key) => [
        key,
        Object.prototype.hasOwnProperty.call(versions, key) ? revision(versions[key]) : invalid(),
      ]),
  );
  return {
    projectId: id(input.projectId),
    kind: kind(input.kind),
    operationId: id(input.operationId),
    targets: targets(input.targets),
    patch,
    termRevisions,
  };
}
