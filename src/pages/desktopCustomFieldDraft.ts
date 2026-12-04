import type { DictKey } from '../i18n';
import {
  assertCustomFieldValue,
  parseCustomFieldReferences,
  type CustomFieldDefinition,
  type CustomFieldRef,
} from '../app/desktopProjectReadPageAccess';
export function validDesktopField(definition: CustomFieldDefinition, value: unknown): boolean {
  if (value === undefined) return !definition.required;
  try {
    assertCustomFieldValue(
      {
        fieldType: definition.fieldType,
        pattern: definition.pattern ?? null,
        minValue: definition.minValue ?? null,
        maxValue: definition.maxValue ?? null,
        targetTypes: definition.targetTypes ?? null,
        cardinality: definition.cardinality ?? null,
        minItems: definition.minItems ?? null,
        maxItems: definition.maxItems ?? null,
        optionIds: definition.options.map((option) => option.id),
      },
      value,
      () => true,
    );
    return true;
  } catch {
    return false;
  }
}
export function validDesktopFields(
  definitions: readonly CustomFieldDefinition[],
  values: Record<string, unknown>,
): boolean {
  return definitions.every((definition) => validDesktopField(definition, values[definition.id]));
}
export function desktopReferenceDraft(value: unknown): CustomFieldRef[] {
  if (value === undefined) return [];
  try {
    return parseCustomFieldReferences(Array.isArray(value) ? value : [value]);
  } catch {
    return [];
  }
}
export const desktopReferenceKey = (ref: CustomFieldRef) =>
  JSON.stringify([ref.targetType, ref.targetId, ref.unitId ?? null, ref.lexemeId ?? null]);

export const DESKTOP_FIELD_TARGET_LABEL: Record<CustomFieldRef['targetType'], DictKey> = {
  project: 'app.projectFields.target.project',
  manuscript: 'app.projectFields.target.manuscript',
  layer: 'app.projectFields.target.layer',
  unit: 'app.projectFields.target.unit',
  media: 'app.projectFields.target.media',
  source: 'app.projectFields.target.source',
  speaker: 'app.projectFields.target.speaker',
  note: 'app.projectFields.target.note',
  conversation: 'app.projectFields.target.conversation',
  message: 'app.projectFields.target.message',
  language: 'app.projectFields.target.language',
  orthography: 'app.projectFields.target.orthography',
  'orthography-bridge': 'app.projectFields.target.orthographyBridge',
  lexeme: 'app.projectFields.target.lexeme',
  'lexeme-sense': 'app.projectFields.target.lexemeSense',
  'analysis-node': 'app.projectFields.target.analysisNode',
  'analysis-relation': 'app.projectFields.target.analysisRelation',
};
