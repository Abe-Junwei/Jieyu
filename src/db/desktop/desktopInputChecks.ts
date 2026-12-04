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
