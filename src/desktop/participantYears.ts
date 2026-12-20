/** Durations and age at acquisition, never birth years or revision counters. */
export function isParticipantYears(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && value <= Number.MAX_SAFE_INTEGER;
}
