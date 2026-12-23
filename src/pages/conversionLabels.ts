import { tf, type Locale, type DictKey } from '../i18n';
import type { ConversionOptions, ConversionInput } from '../types/orthographyConversion';
import { labelOf } from './desktopOrthographyLabels';
export const labels =
  (locale: Locale) =>
  (key: string, values: Record<string, string | number> = {}) =>
    tf(locale, `app.conversion.${key}` as DictKey, values);
export function selected(options: ConversionOptions, input: ConversionInput) {
  return options.directions.filter((d) =>
    input.targets.some((row) => row.languageId === d.languageId && row.targetId === d.targetId),
  );
}
export function defaults(
  manuscriptId: string,
  inputLayerId: string,
  options: ConversionOptions,
  locale: Locale,
): ConversionInput {
  const preferred = options.directions.filter((d) => d.preferred);
  const first = preferred[0] ?? options.directions[0];
  return {
    manuscriptId,
    inputLayerId,
    name: first ? labelOf(first.targetName, locale) : '',
    targets: first ? [{ languageId: first.languageId, targetId: first.targetId }] : [],
    fieldValues: {},
  };
}

export function suggestName(input: ConversionInput, options: ConversionOptions, locale: Locale) {
  const first = input.targets[0];
  const direction = options.directions.find(
    (d) => d.languageId === first?.languageId && d.targetId === first.targetId,
  );
  return direction ? { ...input, name: labelOf(direction.targetName, locale) } : input;
}

export function nameIssue(input: ConversionInput, options: ConversionOptions, locale: Locale) {
  const l = labels(locale);
  if (!input.name) return l('required');
  return selected(options, input).some((d) =>
    d.existingNames.some((n) => n.trim().normalize() === input.name),
  )
    ? l('nameConflict', { name: input.name })
    : '';
}

export function settingsStatus(input: ConversionInput, options: ConversionOptions, error: string) {
  if (!options.directions.length) return 'none';
  if (!input.targets.length) return 'select';
  return error ? 'rename' : 'previewOnly';
}
