import type { AssetAllocation } from './projectAssetAllocation';
import type { AssetLifecycleEdit } from './projectAssetLifecycle';
import type { AssetReconnect } from './projectAssetReconnect';
import type { AssetImport } from './projectAssetImport';
import type {
  AssetPatch,
  AssetLinkInformation,
  AssetLinkCreate,
  AssetLinkEdit,
  AssetLinkPatch,
} from './projectAssets';
import { parseCustomFieldReferences } from './customFieldValidation';
import type { CustomReferenceSearch } from './customFieldReferences';
import type { AnnotationImportFields } from './annotationImportConfiguration';

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function checkAnnotationImportFields(raw: unknown): AnnotationImportFields {
  if (
    !object(raw) ||
    Object.keys(raw).some(
      (key) =>
        ![
          'title',
          'objectLanguageId',
          'workingLanguageId',
          'fieldValues',
          'layerFieldValues',
        ].includes(key),
    )
  )
    throw new Error('annotation creation fields are required');
  const { title, objectLanguageId, workingLanguageId, fieldValues, layerFieldValues } = raw;
  if (
    !object(title) ||
    Object.keys(title).length === 0 ||
    !Object.values(title).every((value) => typeof value === 'string') ||
    !Object.values(title).some((value) => typeof value === 'string' && value.trim() !== '')
  )
    throw new Error('annotation title is empty');
  if (
    typeof objectLanguageId !== 'string' ||
    objectLanguageId.trim() === '' ||
    typeof workingLanguageId !== 'string' ||
    workingLanguageId.trim() === '' ||
    !object(fieldValues) ||
    !object(layerFieldValues)
  )
    throw new Error('annotation creation fields are required');
  return {
    title: title as Record<string, string>,
    objectLanguageId,
    workingLanguageId,
    fieldValues,
    layerFieldValues,
  };
}
export function checkCustomReferenceSearch(raw: Record<string, unknown>): CustomReferenceSearch {
  if (
    Object.keys(raw).some(
      (key) => !['definitionId', 'query', 'offset', 'selected'].includes(key),
    ) ||
    typeof raw.definitionId !== 'string' ||
    raw.definitionId.trim() === '' ||
    typeof raw.query !== 'string' ||
    raw.query.length > 256 ||
    (raw.offset !== undefined && (!Number.isSafeInteger(raw.offset) || Number(raw.offset) < 0))
  )
    throw new Error('reference search is invalid');
  return {
    ...(raw.selected === undefined ? {} : { selected: parseCustomFieldReferences(raw.selected) }),
    definitionId: raw.definitionId,
    query: raw.query,
    offset: raw.offset === undefined ? 0 : Number(raw.offset),
  };
}

export function checkAssetId(raw: Record<string, unknown>): { assetId: string } {
  assetKeys(raw, ['assetId']);
  return { assetId: assetString(raw.assetId) };
}
function assetKeys(raw: Record<string, unknown>, allowed: readonly string[]): void {
  if (Object.keys(raw).some((key) => !allowed.includes(key)))
    throw new Error('unknown asset field');
}
function assetString(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '' || value.includes('\0'))
    throw new Error('asset string is invalid');
  return value;
}
function assetRevision(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw new Error('asset revision is invalid');
  return value;
}
function assetBase(raw: Record<string, unknown>) {
  return {
    assetId: assetString(raw.assetId),
    operationId: assetString(raw.operationId),
    assetExpectedRevision: assetRevision(raw.assetExpectedRevision),
  };
}
function assetObject(value: unknown): Record<string, unknown> {
  if (!object(value)) throw new Error('asset object is invalid');
  return value;
}
function assetText(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || value.includes('\0')) throw new Error('asset text is invalid');
  return value.trim() === '' ? null : value;
}
export function checkAssetList(raw: Record<string, unknown>) {
  assetKeys(raw, ['query', 'deleted']);
  if (raw.query !== undefined && (typeof raw.query !== 'string' || raw.query.includes('\0')))
    throw new Error('asset query is invalid');
  if (raw.deleted !== undefined && typeof raw.deleted !== 'boolean')
    throw new Error('asset deleted filter is invalid');
  return { query: typeof raw.query === 'string' ? raw.query : '', deleted: raw.deleted === true };
}
export function checkAssetPatch(raw: Record<string, unknown>): AssetPatch {
  assetKeys(raw, ['assetId', 'operationId', 'assetExpectedRevision', 'patch']);
  const patch = assetObject(raw.patch);
  assetKeys(patch, ['displayName', 'description', 'sourceText', 'licenseText', 'accessText']);
  if (Object.keys(patch).length === 0) throw new Error('asset patch is empty');
  const parsed: AssetPatch['patch'] = {};
  if ('displayName' in patch) parsed.displayName = assetString(patch.displayName);
  for (const key of ['description', 'sourceText', 'licenseText', 'accessText'] as const)
    if (key in patch) parsed[key] = assetText(patch[key]);
  return { ...assetBase(raw), patch: parsed };
}
function assetLinkInformation(value: unknown, partial: boolean): Partial<AssetLinkInformation> {
  const raw = assetObject(value);
  assetKeys(raw, ['purposeNote', 'additionalRestriction']);
  if (partial && Object.keys(raw).length === 0) throw new Error('asset patch is empty');
  const parsed: Partial<AssetLinkInformation> = {};
  for (const key of ['purposeNote', 'additionalRestriction'] as const)
    if (key in raw) parsed[key] = assetText(raw[key]);
  return parsed;
}
export function checkAssetLink(raw: Record<string, unknown>): AssetLinkCreate {
  assetKeys(raw, ['assetId', 'operationId', 'assetExpectedRevision', 'target', 'information']);
  const target = assetObject(raw.target);
  assetKeys(target, ['kind', 'id']);
  if (
    target.kind !== 'project' &&
    target.kind !== 'manuscript' &&
    target.kind !== 'unit' &&
    target.kind !== 'lexeme'
  )
    throw new Error('asset target kind is invalid');
  const information = assetLinkInformation(
    raw.information === undefined ? {} : raw.information,
    false,
  );
  return {
    ...assetBase(raw),
    target: { kind: target.kind, id: assetString(target.id) },
    information: {
      purposeNote: information.purposeNote ?? null,
      additionalRestriction: information.additionalRestriction ?? null,
    },
  };
}
export function checkAssetUnlink(raw: Record<string, unknown>): AssetLinkEdit {
  assetKeys(raw, [
    'assetId',
    'operationId',
    'assetExpectedRevision',
    'linkId',
    'linkExpectedRevision',
  ]);
  return {
    ...assetBase(raw),
    linkId: assetString(raw.linkId),
    linkExpectedRevision: assetRevision(raw.linkExpectedRevision),
  };
}
export function checkAssetLinkPatch(raw: Record<string, unknown>): AssetLinkPatch {
  assetKeys(raw, [
    'assetId',
    'operationId',
    'assetExpectedRevision',
    'linkId',
    'linkExpectedRevision',
    'patch',
  ]);
  const { patch, ...base } = raw;
  return { ...checkAssetUnlink(base), patch: assetLinkInformation(patch, true) };
}

export function checkAssetCandidate(raw: Record<string, unknown>): { candidateId: string } {
  assetKeys(raw, ['candidateId']);
  return { candidateId: assetString(raw.candidateId) };
}
export function checkAssetImport(raw: Record<string, unknown>): AssetImport {
  assetKeys(raw, ['candidateId', 'operationId', 'choice', 'association']);
  const choice = assetObject(raw.choice);
  let parsed: AssetImport['choice'];
  if (choice.kind === 'new') {
    assetKeys(choice, ['kind', 'information']);
    const patch = checkAssetPatch({
      assetId: 'candidate',
      operationId: 'candidate',
      assetExpectedRevision: 0,
      patch: choice.information,
    }).patch;
    if (patch.displayName === undefined) throw new Error('asset display name is required');
    parsed = {
      kind: 'new',
      information: {
        displayName: patch.displayName,
        description: patch.description ?? null,
        sourceText: patch.sourceText ?? null,
        licenseText: patch.licenseText ?? null,
        accessText: patch.accessText ?? null,
      },
    };
  } else if (choice.kind === 'reuse') {
    assetKeys(choice, ['kind', 'assetId', 'assetExpectedRevision']);
    parsed = {
      kind: 'reuse',
      assetId: assetString(choice.assetId),
      assetExpectedRevision: assetRevision(choice.assetExpectedRevision),
    };
  } else throw new Error('asset import choice is invalid');
  let association: AssetImport['association'] = null;
  if (raw.association !== null && raw.association !== undefined) {
    const value = assetObject(raw.association);
    assetKeys(value, ['target', 'information']);
    const link = checkAssetLink({
      assetId: 'candidate',
      operationId: 'candidate',
      assetExpectedRevision: 0,
      ...value,
    });
    association = { target: link.target, information: link.information };
  }
  return {
    candidateId: assetString(raw.candidateId),
    operationId: assetString(raw.operationId),
    choice: parsed,
    association,
  };
}

export function checkAssetReconnect(raw: Record<string, unknown>): AssetReconnect {
  assetKeys(raw, ['assetId', 'assetExpectedRevision', 'operationId', 'candidateId']);
  return { ...assetBase(raw), candidateId: assetString(raw.candidateId) };
}
export function checkAssetPreviewRelease(raw: Record<string, unknown>): { previewId: string } {
  assetKeys(raw, ['previewId']);
  return { previewId: assetString(raw.previewId) };
}

export function checkAssetLifecycle(raw: Record<string, unknown>): AssetLifecycleEdit {
  assetKeys(raw, ['assetId', 'assetExpectedRevision', 'assetExpectedGeneration', 'operationId']);
  return { ...assetBase(raw), assetExpectedGeneration: assetRevision(raw.assetExpectedGeneration) };
}
export function checkAssetReminders(raw: Record<string, unknown>): Record<string, never> {
  assetKeys(raw, []);
  return {};
}

export function checkAssetTargetSearch(
  raw: Record<string, unknown>,
): import('./projectAssetAssociations').AssetTargetSearch {
  assetKeys(raw, ['kind', 'query', 'offset', 'targetId']);
  if (
    raw.targetId !== undefined &&
    (typeof raw.targetId !== 'string' ||
      raw.targetId.trim() === '' ||
      raw.targetId.length > 500 ||
      raw.targetId.includes('\0'))
  )
    throw new Error('asset target id is invalid');
  if (
    raw.kind !== 'project' &&
    raw.kind !== 'manuscript' &&
    raw.kind !== 'unit' &&
    raw.kind !== 'lexeme'
  )
    throw new Error('asset target kind is invalid');
  if (typeof raw.query !== 'string' || raw.query.includes('\0') || raw.query.length > 500)
    throw new Error('asset query is invalid');
  if (typeof raw.offset !== 'number' || !Number.isSafeInteger(raw.offset) || raw.offset < 0)
    throw new Error('asset offset is invalid');
  return {
    ...(typeof raw.targetId === 'string' ? { targetId: raw.targetId } : {}),
    kind: raw.kind,
    query: raw.query,
    offset: raw.offset,
  };
}

export function checkAssetAllocations(raw: unknown): AssetAllocation[] {
  if (!Array.isArray(raw) || raw.length > 10000) throw new Error('invalid asset allocations');
  return raw.map((value: unknown) => {
    if (value === null || typeof value !== 'object' || Array.isArray(value))
      throw new Error('invalid asset allocation');
    const row = value as Record<string, unknown>;
    if (
      Object.keys(row).some(
        (key) =>
          ![
            'linkId',
            'assetExpectedRevision',
            'linkExpectedRevision',
            'choice',
            'information',
          ].includes(key),
      ) ||
      typeof row.linkId !== 'string' ||
      row.linkId.trim() === '' ||
      !Number.isSafeInteger(row.assetExpectedRevision) ||
      Number(row.assetExpectedRevision) < 0 ||
      !Number.isSafeInteger(row.linkExpectedRevision) ||
      Number(row.linkExpectedRevision) < 0 ||
      !['left', 'right', 'both', 'merged'].includes(String(row.choice))
    )
      throw new Error('invalid asset allocation');
    const result: AssetAllocation = {
      linkId: row.linkId,
      assetExpectedRevision: Number(row.assetExpectedRevision),
      linkExpectedRevision: Number(row.linkExpectedRevision),
      choice: row.choice as AssetAllocation['choice'],
    };
    if (row.information !== undefined) {
      const information = assetLinkInformation(row.information, false);
      result.information = {
        purposeNote: information.purposeNote ?? null,
        additionalRestriction: information.additionalRestriction ?? null,
      };
    }
    return result;
  });
}

export function checkManuscriptAttachments(raw: Record<string, unknown>) {
  assetKeys(raw, ['manuscriptId']);
  return { manuscriptId: assetString(raw.manuscriptId) };
}
