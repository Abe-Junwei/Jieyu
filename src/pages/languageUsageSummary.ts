import type { Metric, Observation } from '../app/desktopProjectReadPageAccess';
import { metrics } from '../desktop/languageMetrics';
import { t, type Locale } from '../i18n';
import { fieldLabel, profileDisplayValue } from './LanguageProfileField';

function latestYear(rows: Observation[]) {
  return rows.reduce<number | null>(
    (year, row) => (row.year != null && (year == null || row.year > year) ? row.year : year),
    null,
  );
}

function latestSurvey(records: Observation[], kind: Metric) {
  const group = records.filter((row) => row.kind === kind);
  const year = latestYear(group);
  const candidates = group.filter((row) => row.year === year);
  // Do not combine sources or choose an arbitrary record when no preference is set.
  return candidates.length === 1 ? candidates[0] : candidates.find((row) => row.is_preferred === 1);
}

export function languageUsageSummary(locale: Locale, records: Observation[]): string[][] {
  const year = latestYear(records);
  const population = latestSurvey(records, 'population');
  const vitality = latestSurvey(records, 'vitality');
  const numbers = new Intl.NumberFormat(locale);
  function entry(row: Observation | undefined, key: string) {
    const value = row?.values[key];
    const label = fieldLabel(locale, key);
    const title =
      value != null && row?.year != null && row.year !== year ? label + ' · ' + row.year : label;
    if (value == null) return [title, '—'];
    return [
      title,
      typeof value === 'number' ? numbers.format(value) : profileDisplayValue(locale, key, value),
    ];
  }
  const level =
    metrics.vitality.find((key) => vitality?.values[key] != null) ?? 'endangerment_level';
  return [
    [t(locale, 'app.projectInfo.recent'), String(year ?? '—')],
    entry(population, 'speaker_count_l1'),
    entry(population, 'speaker_count_l2'),
    entry(vitality, level),
  ];
}
