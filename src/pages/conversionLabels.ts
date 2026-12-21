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
    name: first ? labels(locale)('suggest', { target: labelOf(first.targetName, locale) }) : '',
    targets: first ? [{ languageId: first.languageId, targetId: first.targetId }] : [],
    fieldValues: {},
  };
}
