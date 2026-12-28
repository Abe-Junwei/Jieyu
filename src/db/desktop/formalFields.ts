import { publicLabel, publicSearchMatch } from './formalText';
import type Database from 'better-sqlite3';
import { searchReferenceCandidates, type CustomReferenceCandidate } from './customFieldReferences';
import { assertDefinitionValue, listDefinitions, type CustomFieldDefinition } from './customFields';
import { parseCustomFieldReferences, type CustomFieldTarget } from './customFieldValidation';
import { readFieldworkBatch } from './fieldworkBatch';
import { BatchError } from './fieldworkBatchInput';
import { InvalidReadScope } from './formalRead';
import { readMetadata } from './metadataSnapshot';
import { readAssetSensitivity } from './projectAssetSensitivity';
import { getProjectIdentity } from './projectIdentity';

type Db = InstanceType<typeof Database>;
const hosts = new Set<CustomFieldTarget>([
  'project',
  'manuscript',
  'layer',
  'speaker',
  'language',
  'orthography',
  'orthography-bridge',
]);
const visibleTargets = new Set<CustomFieldTarget>([...hosts, 'unit']);
function labels(map: Record<string, string>) {
  return Object.fromEntries(Object.entries(map).filter(([, value]) => publicLabel.test(value)));
}
function definitions(db: Db) {
  return listDefinitions(db).filter((d) => hosts.has(d.targetType));
}
function publicDefinition(d: CustomFieldDefinition) {
  const { id, revision, name, fieldType, targetType, required, options, sortOrder } = d;
  return {
    id,
    revision,
    name: labels(name),
    fieldType,
    targetType,
    required,
    sortOrder,
    options: options.map((o) => ({ id: o.id, label: labels(o.label), sortOrder: o.sortOrder })),
    targetTypes: d.targetTypes?.filter((type) => visibleTargets.has(type)) ?? [],
    cardinality: d.cardinality ?? null,
    minItems: d.minItems ?? null,
    maxItems: d.maxItems ?? null,
    minValue: d.minValue ?? null,
    maxValue: d.maxValue ?? null,
  };
}
function references(db: Db, definitionId: string, query: string) {
  const definition = definitions(db).find((d) => d.id === definitionId);
  if (definition?.fieldType !== 'ref') throw new InvalidReadScope();
  // Limit the SQL source list before searching. Excluded targets must never affect counts.
  const targets = definition.targetTypes?.filter((t) => visibleTargets.has(t)) ?? [];
  if (targets.length === 0) throw new InvalidReadScope();
  const entries: CustomReferenceCandidate[] = [];
  let offset: number | null = 0;
  do {
    const page: ReturnType<typeof searchReferenceCandidates> = searchReferenceCandidates(
      db,
      targets,
      { query, offset },
    );
    entries.push(...page.entries.filter((row) => publicSearchMatch(row, query)));
    offset = page.next;
  } while (offset !== null);
  return entries.map(({ ref, label, context }) => ({
    definitionRevision: definition.revision,
    ref: { targetId: ref.targetId, targetType: ref.targetType },
    label: labels(label),
    context: labels(context),
  }));
}

// Do not return arbitrary text, URLs, defaults or fields from other hosts.
function manuscriptValues(db: Db, id: string, fields: CustomFieldDefinition[]) {
  const { fieldValues } = readMetadata(db, 'manuscript', id);
  return fields.flatMap((d) => {
    if (
      d.targetType !== 'manuscript' ||
      !Object.hasOwn(fieldValues, d.id) ||
      d.fieldType === 'text' ||
      d.fieldType === 'url'
    )
      return [];
    const value = fieldValues[d.id];
    assertDefinitionValue(
      db,
      d,
      d.options.map((o) => o.id),
      value,
      'stored',
    );
    if (d.fieldType === 'ref') {
      const refs = parseCustomFieldReferences(d.cardinality === 'many' ? value : [value]);
      if (refs.some((r) => !visibleTargets.has(r.targetType))) return [];
      // Stored references can outlive their targets. Reuse the active desktop
      // selection lookup without running a search across unrelated targets.
      const selected = searchReferenceCandidates(db, [], {
        query: '',
        offset: 0,
        selected: refs,
      }).selected;
      if (
        selected.some(
          (r) =>
            Object.keys(labels(r.label)).length === 0 &&
            Object.keys(labels(r.context)).length === 0,
        )
      )
        return [];
    }
    return [{ definitionId: d.id, definitionRevision: d.revision, value }];
  });
}
function batch(db: Db, kind: string, ids: string[]) {
  const projectId = getProjectIdentity(db)?.id;
  if (projectId === undefined || (kind !== 'manuscript' && kind !== 'asset'))
    throw new InvalidReadScope();
  if (kind === 'asset') {
    const sensitive = readAssetSensitivity(db);
    if (ids.some((id) => sensitive.has(id))) throw new InvalidReadScope();
  }
  const fields = kind === 'manuscript' ? definitions(db) : [];
  const { targets } = readFieldworkBatch(db, { projectId, kind, ids });
  return targets.map(
    ({ id, expectedRevision, expectedGeneration, relations, languages, capture }) => ({
      id,
      kind,
      revision: expectedRevision,
      lifecycleGeneration: expectedGeneration,
      relations,
      languages: languages ?? [],
      capture: capture
        ? {
            capturePeriod: capture.capturePeriod,
            hasLocationText: capture.locationText !== null,
            hasCoordinates: capture.coordinates !== null,
          }
        : null,
      fieldValues: kind === 'manuscript' ? manuscriptValues(db, id, fields) : [],
    }),
  );
}

export function formalFields(db: Db, command: string, args: Record<string, string>) {
  const keys = Object.keys(args);
  if (
    Object.values(args).some(
      (v) => typeof v !== 'string' || v.includes('\0') || /[\uD800-\uDFFF]/u.test(v),
    )
  )
    throw new InvalidReadScope();
  if (command === 'customFields.listDefinitions' && keys.length === 0)
    return definitions(db).map(publicDefinition);
  if (
    command === 'customFields.searchReferences' &&
    args.definitionId !== undefined &&
    args.definitionId.trim() !== '' &&
    keys.every((k) => k === 'definitionId' || k === 'query') &&
    (args.query ?? '').length <= 256
  )
    return references(db, args.definitionId, args.query ?? '');
  if (
    command === 'fieldwork.read' &&
    args.kind !== undefined &&
    args.ids !== undefined &&
    keys.length === 2 &&
    /^[^,\s]+(?:,[^,\s]+)*$/.test(args.ids)
  ) {
    try {
      return batch(db, args.kind, args.ids.split(','));
    } catch (error) {
      if (error instanceof BatchError) throw new InvalidReadScope();
      throw error;
    }
  }
  throw new InvalidReadScope();
}
