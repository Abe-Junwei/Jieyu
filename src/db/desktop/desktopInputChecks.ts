export { checkBatchInput, checkBatchSelection } from './fieldworkBatchInput';
import type { PresetEdit } from './namingPresets';
import { normalizePrefix, normalizePresetName } from './namingRules';
import type { ManuscriptNaming, ManuscriptPreviewInput } from './manuscriptNaming';
import type { PresetPreviewInput, FilePreviewInput } from './namingPresetImport';
import { checkMaterialEdit } from './materialInput';
export { checkMaterialEdit };
import { isParticipantYears } from '../../desktop/participantYears';
import type { ParticipantSave } from './participantTypes';
import { capturePeriod } from './capturePeriod';
import type { AssetLifecycleEdit } from './projectAssetLifecycle';
import type { AssetReconnect } from './projectAssetReconnect';
import type { AssetImport } from './projectAssetImport';
import type { CapturePatch } from './assetCapture';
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
    Object.keys(title).length !== 1 ||
    typeof title.und !== 'string' ||
    title.und.trim() === '' ||
    title.und.includes('\0')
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
  assetKeys(raw, [
    'assetId',
    'operationId',
    'assetExpectedRevision',
    'assetExpectedGeneration',
    'patch',
  ]);
  const patch = assetObject(raw.patch);
  assetKeys(patch, [
    'displayName',
    'description',
    'sourceText',
    'licenseText',
    'accessText',
    'sharingAllowed',
    'locationText',
    'coordinates',
    'capturePeriod',
    'material',
    'languages',
  ]);
  if (Object.keys(patch).length === 0) throw new Error('asset patch is empty');
  const parsed: AssetPatch['patch'] = {};
  if ('material' in patch) parsed.material = checkMaterialEdit(patch.material);
  if ('languages' in patch) {
    if (!Array.isArray(patch.languages)) throw Error('invalid asset languages');
    parsed.languages = patch.languages.map((value) => {
      const row = assetObject(value);
      assetKeys(row, ['languageId', 'orthographyId']);
      return {
        languageId: assetString(row.languageId),
        orthographyId: row.orthographyId === null ? null : assetString(row.orthographyId),
      };
    });
  }
  if ('locationText' in patch) parsed.locationText = assetText(patch.locationText);
  if ('coordinates' in patch) {
    if (patch.coordinates === null) parsed.coordinates = null;
    else {
      const pair = assetObject(patch.coordinates);
      assetKeys(pair, ['latitude', 'longitude']);
      const { latitude, longitude } = pair;
      if (
        typeof latitude !== 'number' ||
        typeof longitude !== 'number' ||
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        Math.abs(latitude) > 90 ||
        Math.abs(longitude) > 180
      )
        throw new Error('invalid coordinates');
      parsed.coordinates = { latitude, longitude };
    }
  }
  if ('capturePeriod' in patch) {
    const period = assetObject(patch.capturePeriod);
    assetKeys(period, [
      'startDate',
      'startTime',
      'endDate',
      'endTime',
      'range',
      'timeZone',
      'estimated',
    ]);
    if (
      Object.keys(period).length === 0 ||
      ('range' in period && typeof period.range !== 'boolean') ||
      Object.values(period).includes(undefined)
    )
      throw new Error('invalid capture patch');
    // Validate both partial endpoints independently. Check range ordering against live values after receipt lookup.
    for (const side of ['start', 'end']) {
      const date = period[side + 'Date'] ?? null,
        time = period[side + 'Time'] ?? null;
      capturePeriod(
        {
          start: { date, time },
          end: null,
          estimated: period.estimated ?? false,
          timeZone: period.timeZone ?? null,
        },
        true,
      );
    }
    parsed.capturePeriod = period;
  }
  if ('displayName' in patch) parsed.displayName = assetString(patch.displayName);
  for (const key of ['description', 'sourceText', 'licenseText', 'accessText'] as const)
    if (key in patch) parsed[key] = assetText(patch[key]);
  if ('sharingAllowed' in patch) {
    const allowed = patch.sharingAllowed;
    if (allowed !== 0 && allowed !== 1) throw new Error('asset sharing authorization is invalid');
    parsed.sharingAllowed = allowed;
  }
  return {
    ...assetBase(raw),
    assetExpectedGeneration: assetRevision(raw.assetExpectedGeneration),
    patch: parsed,
  };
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
  if (target.kind !== 'manuscript' && target.kind !== 'lexeme')
    throw new Error('asset target kind is invalid');
  const information = assetLinkInformation(
    raw.information === undefined ? {} : raw.information,
    false,
  );
  if (target.kind === 'manuscript' && Object.values(information).some((value) => value !== null))
    throw new Error('manuscript attachments do not have association information');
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
function namingNumber(value: unknown): number {
  const n = assetRevision(value);
  if (n < 1 || n > 999999999) throw Error('naming number invalid');
  return n;
}
function presetRevision(value: unknown): number {
  const n = assetRevision(value);
  if (n === 0) throw Error('naming revision invalid');
  return n;
}
function presetDescription(value: unknown): string {
  if (typeof value !== 'string' || /[\p{Cs}\u0000]/u.test(value))
    throw Error('naming description invalid');
  return value;
}
export function checkPresetEdit(raw: Record<string, unknown>): PresetEdit {
  const { action } = raw;
  const operationId = assetString(raw.operationId);
  const base = ['action', 'operationId'];
  const fields = ['name', 'prefix', 'nextNumber'];
  if (action === 'create') {
    assetKeys(raw, [...base, ...fields]);
    return {
      action,
      operationId,
      name: normalizePresetName(assetString(raw.name)),
      prefix: normalizePrefix(assetString(raw.prefix)),
      nextNumber: namingNumber(raw.nextNumber),
    };
  }
  const target = {
    operationId,
    id: assetString(raw.id),
    expectedRevision: presetRevision(raw.expectedRevision),
  };
  const keys = [...base, 'id', 'expectedRevision'];
  if (action === 'update') {
    assetKeys(raw, [...keys, ...fields]);
    return {
      action,
      ...target,
      name: normalizePresetName(assetString(raw.name)),
      prefix: normalizePrefix(assetString(raw.prefix)),
      ...(raw.nextNumber === undefined ? {} : { nextNumber: namingNumber(raw.nextNumber) }),
    };
  }
  assetKeys(raw, keys);
  if (action === 'disable' || action === 'enable' || action === 'delete')
    return { action, ...target };
  throw Error('naming action invalid');
}
export function checkPresetPreview(raw: Record<string, unknown>): PresetPreviewInput {
  assetKeys(raw, ['candidateId', 'presetId', 'description']);
  return {
    candidateId: assetString(raw.candidateId),
    presetId: assetString(raw.presetId),
    description: presetDescription(raw.description),
  };
}
function manualStem(stem: unknown) {
  if (typeof stem !== 'string' || stem.length > 2000) throw Error('naming filename invalid');
  return stem;
}
export function checkManuscriptPreview(raw: Record<string, unknown>): ManuscriptPreviewInput {
  assetKeys(raw, ['assetId', 'name']);
  const assetId = raw.assetId === null ? null : assetString(raw.assetId);
  return 'name' in raw ? { assetId, name: manualStem(raw.name) } : { assetId };
}
export function checkManuscriptNaming(value: unknown): ManuscriptNaming {
  const raw = assetObject(value);
  assetKeys(raw, ['mode', 'sourceName']);
  if (raw.mode !== 'manual' && raw.mode !== 'suggested' && raw.mode !== 'prefilled')
    throw Error('naming mode invalid');
  return {
    mode: raw.mode,
    sourceName: raw.sourceName === null ? null : assetString(raw.sourceName),
  };
}
export function checkFilePreview(raw: Record<string, unknown>): FilePreviewInput {
  assetKeys(raw, ['candidateId', 'stem']);
  const candidateId = assetString(raw.candidateId);
  return 'stem' in raw ? { candidateId, stem: manualStem(raw.stem) } : { candidateId };
}
function checkImportNaming(
  value: unknown,
  choice: AssetImport['choice'],
): NonNullable<AssetImport['naming']> {
  if (choice.kind !== 'new') throw Error('naming requires new asset');
  const raw = assetObject(value);
  if (raw.mode === 'original') {
    assetKeys(raw, ['mode']);
    return { mode: 'original' };
  }
  if (raw.mode === 'manual') {
    assetKeys(raw, ['mode', 'stem']);
    return { mode: 'manual', stem: manualStem(raw.stem) };
  }
  assetKeys(raw, ['presetId', 'description', 'expectedRevision', 'number']);
  return {
    presetId: assetString(raw.presetId),
    description: presetDescription(raw.description),
    expectedRevision: presetRevision(raw.expectedRevision),
    number: namingNumber(raw.number),
  };
}
export function checkAssetImport(raw: Record<string, unknown>): AssetImport {
  assetKeys(raw, ['candidateId', 'operationId', 'choice', 'association', 'naming']);
  const choice = assetObject(raw.choice);
  let parsed: AssetImport['choice'];
  if (choice.kind === 'new') {
    assetKeys(choice, ['kind', 'information', 'capture']);
    assetKeys(assetObject(choice.information), [
      'displayName',
      'description',
      'sourceText',
      'licenseText',
      'accessText',
      'sharingAllowed',
    ]);
    const patch = checkAssetPatch({
      assetId: 'candidate',
      operationId: 'candidate',
      assetExpectedRevision: 0,
      assetExpectedGeneration: 0,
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
        ...(patch.sharingAllowed === undefined ? {} : { sharingAllowed: patch.sharingAllowed }),
      },
      ...(choice.capture === undefined || choice.capture === null
        ? {}
        : { capture: checkImportCapture(choice.capture) }),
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
    ...(raw.naming === undefined ? {} : { naming: checkImportNaming(raw.naming, parsed) }),
    association,
  };
}

function checkImportCapture(value: unknown): CapturePatch {
  const capture = assetObject(value);
  assetKeys(capture, ['locationText', 'coordinates', 'capturePeriod']);
  if (Object.keys(capture).length === 0) throw new Error('invalid capture patch');
  const patch = checkAssetPatch({
    assetId: 'candidate',
    operationId: 'candidate',
    assetExpectedRevision: 0,
    assetExpectedGeneration: 0,
    patch: capture,
  }).patch;
  return {
    ...(patch.locationText === undefined ? {} : { locationText: patch.locationText }),
    ...(patch.coordinates === undefined ? {} : { coordinates: patch.coordinates }),
    ...(patch.capturePeriod === undefined ? {} : { capturePeriod: patch.capturePeriod }),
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

export function checkManuscriptAttachments(raw: Record<string, unknown>) {
  assetKeys(raw, ['manuscriptId']);
  return { manuscriptId: assetString(raw.manuscriptId) };
}

export const profileFields = [
  'code',
  'name',
  'pseudonym',
  'gender',
  'birthYear',
  'birthDate',
  'dialect',
  'accent',
  'origin',
  'birthplace',
  'raisedIn',
  'residence',
  'residenceYears',
  'ethnicity',
  'occupation',
  'education',
  'educationOther',
  'schoolYears',
  'communityRole',
  'backgroundNote',
  'institution',
  'department',
  'position',
  'phone',
  'email',
  'otherContact',
  'address',
  'consentStatus',
  'consentDate',
  'consentMethod',
  'consentNote',
  'consentConditions',
  'accessRights',
  'notes',
] as const;

export { isParticipantYears };

// Only inspection may parse retired requests to match an existing receipt.
export function checkParticipantReceipt(raw: Record<string, unknown>) {
  function invalid(): never {
    throw Error('participant profile is invalid');
  }
  function record(v: unknown, keys?: readonly string[]) {
    if (
      v === null ||
      typeof v !== 'object' ||
      Array.isArray(v) ||
      (keys && Object.keys(v).some((k) => !keys.includes(k)))
    )
      invalid();
    return v as Record<string, unknown>;
  }
  function text(v: unknown) {
    if (typeof v !== 'string' || v.trim() === '') invalid();
    return v;
  }
  function strings(v: unknown) {
    if (!Array.isArray(v)) invalid();
    v.forEach(text);
    if (new Set(v).size !== v.length) invalid();
  }
  function number(v: unknown) {
    if (v !== null && (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0)) invalid();
  }
  const levels = [
    'externalLabel',
    'languageId',
    'relationship',
    'proficiency',
    'frequency',
    'contexts',
    'listening',
    'speaking',
    'reading',
    'writing',
  ];

  const { operationId, basis, id, action } = raw;
  text(operationId);
  text(basis);
  if (id !== null) text(id);
  const keys = ['operationId', 'basis', 'action', 'id'];
  if (action === 'delete' || action === 'remove') {
    record(raw, keys);
    if (id === null) invalid();
  } else {
    if (action !== 'save') invalid();
    record(raw, [...keys, 'data']);
    const { fields, projectRoles, newRoles, languages, evidence, fieldValues } = record(raw.data, [
      'fields',
      'projectRoles',
      'newRoles',
      'languages',
      'evidence',
      'fieldValues',
    ]);
    if (projectRoles !== null) strings(projectRoles);
    strings(newRoles);
    record(fieldValues);
    for (const [k, v] of Object.entries(record(fields, profileFields))) {
      if (v === null) {
        if (k === 'code') invalid();
        continue;
      }
      if (k === 'notes') {
        for (const [key, n] of Object.entries(record(v))) {
          text(key);
          text(n);
        }
      } else if (k === 'birthYear') number(v);
      else if (k === 'residenceYears' || k === 'schoolYears') {
        if (!isParticipantYears(v)) invalid();
      } else if (k !== 'code' || id !== null || v !== '') text(v);
    }
    if (!Array.isArray(languages) || !Array.isArray(evidence)) invalid();
    for (const v of languages) {
      const item = record(v, ['id', 'fromChildhood', 'acquiredAge', ...levels]);
      text(item.id);
      if (typeof item.fromChildhood !== 'boolean') invalid();
      if (
        item.acquiredAge !== null &&
        (!isParticipantYears(item.acquiredAge) || item.fromChildhood)
      )
        invalid();
      for (const k of levels) if (item[k] !== null) text(item[k]);
    }
    for (const v of evidence) {
      const item = record(v, ['assetId', 'sha256', 'startMs', 'endMs', 'local']);
      if ('local' in item) {
        const local = record(item.local);
        text(local.candidateId);
        if (local.kind === 'new') {
          record(local, ['kind', 'candidateId', 'displayName', 'sourceText']);
          if (local.candidateId !== item.assetId || text(local.displayName).includes('\0'))
            invalid();
          if (local.sourceText !== null && text(local.sourceText).includes('\0')) invalid();
        } else if (local.kind === 'reuse') {
          record(local, ['kind', 'candidateId', 'assetExpectedRevision']);
          if (local.assetExpectedRevision === null) invalid();
          number(local.assetExpectedRevision);
        } else invalid();
      }
      text(item.assetId);
      text(item.sha256);
      number(item.startMs);
      number(item.endMs);
    }
  }
  return raw;
}

export function checkParticipantSave(raw: Record<string, unknown>): ParticipantSave {
  const checked = checkParticipantReceipt(raw);
  if (
    checked.action === 'remove' ||
    (checked.action === 'save' && (checked.data as Record<string, unknown>).projectRoles === null)
  )
    throw Error('participant profile is invalid');
  return checked as ParticipantSave;
}
