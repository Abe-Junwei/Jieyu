import type Database from 'better-sqlite3';
import { ruleTable } from '../../utils/orthographyTable';
import {
  createBridge,
  updateBridge,
  planBridge,
  listBridges,
  type ProjectBridge,
} from './bridgeStore';
import {
  readOrthography,
  createOrthography,
  updateOrthography,
  type ProjectOrthography,
} from './catalog';
import { assertDefinitionValue, requireDefinition, requiredDefinitionIds } from './customFields';
import { withEditReceipt } from './editReceipts';
import { desktopOperations } from './operationContract';
import { schemeReferences, type SchemeFields } from './orthographyProfile';
import { assertProjectDirectoryLanguage } from './projectLanguages';
import {
  catalogWrites,
  catalogId,
  newScheme,
  changeScheme,
  newBridge,
  changeBridge,
} from './standaloneCatalogSchemas';

export { catalogWrites };
type Db = InstanceType<typeof Database>;
type Method = (typeof catalogWrites)[number]['command'];
export function checkedCatalog(method: Method, request: unknown) {
  const access = desktopOperations[method].standaloneWrite;
  if (
    access?.method !== method ||
    access.operationId !== 'required' ||
    access.preview !== 'required'
  )
    throw Error();
  const kind = access.receipt;
  if (method === 'orthographies.create' && kind === 'orthographyCreate') {
    const { projectId, ...raw } = newScheme.parse(request);
    return {
      projectId,
      method,
      kind,
      input: { ...desktopOperations[method].check(raw), operationId: raw.operationId },
    } as const;
  }
  if (method === 'orthographies.update' && kind === 'orthographyUpdate') {
    const { projectId, ...raw } = changeScheme.parse(request);
    return {
      projectId,
      method,
      kind,
      input: { ...desktopOperations[method].check(raw), operationId: raw.operationId },
    } as const;
  }
  if (method === 'bridges.create' && kind === 'bridgeCreate') {
    const { projectId, ...raw } = newBridge.parse(request);
    return {
      projectId,
      method,
      kind,
      input: { ...desktopOperations[method].check(raw), operationId: raw.operationId },
    } as const;
  }
  if (method === 'bridges.update' && kind === 'bridgeUpdate') {
    const { projectId, ...raw } = changeBridge.parse(request);
    return {
      suppliedSamples: raw.sampleCases !== undefined,
      projectId,
      method,
      kind,
      input: { ...desktopOperations[method].check(raw), operationId: raw.operationId },
    } as const;
  }
  throw Error();
}
export type CatalogAction = ReturnType<typeof checkedCatalog>;
function checkFields(
  db: Db,
  target: 'orthography' | 'orthography-bridge',
  values: Record<string, unknown> = {},
  missing = requiredDefinitionIds(db, target),
  basis: { definitionId: string; revision: number }[] = [],
) {
  const keys = Object.keys(values);
  if (missing.some((k) => !Object.hasOwn(values, k))) throw Error();
  const bridge = target === 'orthography-bridge';
  if (bridge && (keys.length !== missing.length || basis.length !== keys.length)) throw Error();
  for (const key of keys) {
    const d = requireDefinition(db, key);
    if (d.targetType !== target || d.fieldType === 'ref') throw Error();
    if (bridge && !basis.some((b) => b.definitionId === key && b.revision === d.revision))
      throw Error();
    assertDefinitionValue(
      db,
      d,
      d.options.map((o) => o.id),
      values[key],
    );
  }
  return keys;
}
function schemeValue(key: keyof SchemeFields, value: string | null) {
  if (value === null) return null;
  const text = value.trim();
  if (key === 'characters') return text.split(/\s+/).join(' ');
  if (key === 'variantGroups') {
    const groups = text.split('\n').map((line) => line.trim().split(/\s+/));
    if (groups.some((g) => g.length < 2) || new Set(groups.flat()).size !== groups.flat().length)
      throw Error();
    return groups.map((g) => g.join(' ')).join('\n');
  }
  return text;
}
function nextRevision(current: number | undefined, changed: boolean) {
  const next = current === undefined ? 0 : current + Number(changed);
  if (!Number.isSafeInteger(next)) throw Error();
  return next;
}
function schemePreview(
  db: Db,
  action: Extract<CatalogAction, { kind: 'orthographyUpdate' | 'orthographyCreate' }>,
) {
  const { input } = action;
  const existing = 'id' in input ? readOrthography(db, input.id) : null;
  if ('id' in input && (input.remove === true || input.expectedRevision !== existing?.revision))
    throw Error();
  const languageId = catalogId.parse(
    'languageId' in input ? input.languageId : existing?.languageId,
  );
  assertProjectDirectoryLanguage(db, languageId);
  const fieldIds = 'languageId' in input ? checkFields(db, 'orthography', input.fieldValues) : [];
  const scriptTag = input.scriptTag.trim();
  const changedLocales = Object.entries(input.name ?? {})
    .filter(([key, value]) => existing?.name[key] !== value.trim())
    .map(([key]) => key);
  const changedFields = (Object.keys(input.fields ?? {}) as (keyof SchemeFields)[]).filter(
    (key) => {
      const value = schemeValue(key, input.fields![key]!);
      return value !== (existing?.fields?.[key] ?? null);
    },
  );
  if (existing && changedFields.includes('normalization')) {
    for (const row of listBridges(db)) {
      if (
        row.targetOrthographyId === existing.id &&
        row.status === 'active' &&
        !ruleTable(row.rules, row.sampleCases, input.fields?.normalization).valid
      )
        throw Error();
    }
  }
  const changed =
    !existing ||
    existing.scriptTag !== scriptTag ||
    changedFields.length > 0 ||
    changedLocales.length > 0;
  return {
    languageId,
    scriptTag,
    changed,
    changedFields,
    changedLocales,
    names: Object.fromEntries(Object.entries(input.name ?? {}).map(([k, v]) => [k, v.trim()])),
    fieldIds,
    revision: nextRevision(existing?.revision, changed),
    references: existing ? schemeReferences(db, existing.id) : [],
    ...(existing ? { orthographyId: existing.id } : {}),
  };
}
export function catalogPreview(db: Db, action: CatalogAction) {
  if (action.kind === 'orthographyCreate' || action.kind === 'orthographyUpdate')
    return schemePreview(db, action);
  const { input } = action;
  const { sourceOrthographyId, targetOrthographyId } = input;
  const { existing, rules, sampleCases } = planBridge(db, input, 'id' in input ? input : undefined);
  if (existing && existing.status !== 'active') throw Error();
  if (
    existing &&
    existing.sampleCases.length > 0 &&
    action.kind === 'bridgeUpdate' &&
    !action.suppliedSamples
  )
    throw Error();
  assertProjectDirectoryLanguage(db, readOrthography(db, sourceOrthographyId).languageId);
  const taken = db
    .prepare(
      "SELECT id FROM orthography_bridges WHERE status='active' AND source_orthography_id=? AND target_orthography_id=?",
    )
    .get(sourceOrthographyId, targetOrthographyId) as { id: string } | undefined;
  if (taken && taken.id !== existing?.id) throw Error();
  const fieldIds = checkFields(
    db,
    'orthography-bridge',
    input.fieldValues,
    existing?.missingRequired,
    input.definitionRevisions,
  );
  const changed =
    !existing ||
    fieldIds.length > 0 ||
    existing.targetOrthographyId !== targetOrthographyId ||
    JSON.stringify(existing.rules) !== JSON.stringify(rules) ||
    JSON.stringify(existing.sampleCases) !== JSON.stringify(sampleCases);
  return {
    sourceOrthographyId,
    targetOrthographyId,
    rules,
    fieldIds,
    changed,
    revision: nextRevision(existing?.revision, changed),
    sampleCount: sampleCases.length,
    previousSampleCount: existing?.sampleCases.length ?? 0,
    referenced: existing?.referenced ?? false,
    ...(existing ? { bridgeId: existing.id } : {}),
  };
}
export function saveCatalog(db: Db, action: CatalogAction) {
  const { kind, input } = action;
  const plan = catalogPreview(db, action);
  return withEditReceipt<ProjectBridge | ProjectOrthography>(
    db,
    { operationId: input.operationId, kind, payload: input, manuscriptId: () => null },
    () => {
      const row =
        kind === 'orthographyCreate'
          ? createOrthography(db, input)
          : kind === 'orthographyUpdate'
            ? updateOrthography(db, input)
            : kind === 'bridgeCreate'
              ? createBridge(db, input)
              : updateBridge(db, input);
      if (row.revision !== plan.revision) throw Error();
      return row;
    },
  );
}
export function catalogIdentity(action: CatalogAction, result: unknown) {
  if (result === null || typeof result !== 'object' || !('id' in result)) return;
  const id = catalogId.safeParse(result.id);
  const { input } = action;
  if (!id.success || ('id' in input && id.data !== input.id)) return;
  if ('sourceOrthographyId' in input) {
    const row = result as ProjectBridge;
    if (
      row.status !== 'active' ||
      row.engine !== 'table-map' ||
      row.sourceOrthographyId !== input.sourceOrthographyId ||
      row.targetOrthographyId !== input.targetOrthographyId
    )
      return;
    return { bridgeId: id.data };
  }
  const row = result as ProjectOrthography;
  if (
    row.removed === true ||
    row.scriptTag !== input.scriptTag.trim() ||
    ('languageId' in input && row.languageId !== input.languageId)
  )
    return;
  return { orthographyId: id.data };
}
