/** View-only projection and diagnosis for a pending source alignment. Formal times stay unchanged. */

/** Electron IPC prefixes the domain message; match the token, not the whole string. */
export function errorMentions(error: unknown, token: string): boolean {
  return error instanceof Error && error.message.includes(token);
}

export interface SourceAlignmentGesture {
  begin(clientX: number, zoomPxPerSec: number): void;
  move(clientX: number, zoomPxPerSec: number): void;
  end(): void;
  cancel(): void;
  nudge(deltaMs: number): void;
}

export interface SourceAlignmentDiagnosis {
  timed: number;
  untimed: number;
  contained: number;
  crossing: number;
  outside: number;
  /** Every timed span and point lands inside the new recording. */
  fits: boolean;
}

interface TimedLike {
  startMs: number | null;
  endMs: number | null;
}

interface PointLike {
  timeMs: number;
}

interface LayerLike {
  units: readonly TimedLike[];
  points: readonly PointLike[];
}

interface ReadLike {
  units: readonly TimedLike[];
  layers: readonly LayerLike[];
}

function shifted(timeMs: number, offsetMs: number): number {
  const next = timeMs + offsetMs;
  return Number.isSafeInteger(next) ? next : timeMs;
}

export function projectUnitTimes<T extends TimedLike>(
  units: readonly T[] | undefined,
  offsetMs: number,
): readonly T[] | undefined {
  if (units === undefined || offsetMs === 0) return units;
  return units.map((unit) =>
    unit.startMs === null || unit.endMs === null
      ? unit
      : { ...unit, startMs: shifted(unit.startMs, offsetMs), endMs: shifted(unit.endMs, offsetMs) },
  );
}

/** Display copy. The input model is left on the formal clock. */
export function projectSourceRead<T extends ReadLike>(model: T | null, offsetMs: number): T | null {
  if (model === null || offsetMs === 0) return model;
  return {
    ...model,
    units: projectUnitTimes(model.units, offsetMs) ?? [],
    layers: model.layers.map((layer) => ({
      ...layer,
      units: projectUnitTimes(layer.units, offsetMs) ?? [],
      points: layer.points.map((point) => ({ ...point, timeMs: shifted(point.timeMs, offsetMs) })),
    })),
  };
}

export function dragOffset(
  savedMs: number,
  originX: number,
  clientX: number,
  zoomPxPerSec: number,
): number {
  if (!(zoomPxPerSec > 0) || !Number.isFinite(clientX) || !Number.isFinite(originX)) return savedMs;
  const delta = Math.round(((clientX - originX) / zoomPxPerSec) * 1000);
  const next = savedMs + delta;
  return Number.isSafeInteger(next) ? next : savedMs;
}

export function keyboardOffset(savedMs: number, deltaMs: number): number {
  if (!Number.isSafeInteger(deltaMs)) return savedMs;
  const next = savedMs + deltaMs;
  return Number.isSafeInteger(next) ? next : savedMs;
}

export function diagnoseSourceAlignment(
  units: readonly TimedLike[],
  points: readonly PointLike[],
  offsetMs: number,
  durationMs: number,
): SourceAlignmentDiagnosis {
  let untimed = 0;
  let contained = 0;
  let crossing = 0;
  let outside = 0;
  const place = (startMs: number, endMs: number) => {
    const start = startMs + offsetMs;
    const end = endMs + offsetMs;
    if (start >= 0 && end <= durationMs) contained += 1;
    else if (end < 0 || start > durationMs) outside += 1;
    else crossing += 1;
  };
  for (const unit of units) {
    if (unit.startMs === null || unit.endMs === null) untimed += 1;
    else place(unit.startMs, unit.endMs);
  }
  for (const point of points) {
    if (typeof point?.timeMs !== 'number') continue;
    place(point.timeMs, point.timeMs);
  }
  const timed = contained + crossing + outside;
  return {
    timed,
    untimed,
    contained,
    crossing,
    outside,
    fits: timed > 0 && outside === 0 && crossing === 0,
  };
}

export function outsideAudioBands(
  spans: readonly { startMs: number; endMs: number }[],
  durationMs: number,
): { leadMs: number; tailMs: number } {
  let leadMs = 0;
  let tailMs = 0;
  for (const span of spans) {
    if (span.startMs < 0) leadMs = Math.max(leadMs, -span.startMs);
    if (span.endMs > durationMs) tailMs = Math.max(tailMs, span.endMs - durationMs);
  }
  return { leadMs, tailMs };
}

export function clampMediaSeconds(time: number, durationSec: number): number {
  if (!Number.isFinite(time)) return 0;
  const start = Math.max(0, time);
  if (Number.isFinite(durationSec) && durationSec > 0) return Math.min(start, durationSec);
  return start;
}

/** Null when the range has no overlap with the recording, so playback does not seek before zero. */
export function clampMediaRange(
  start: number,
  end: number,
  durationSec: number,
): { start: number; end: number } | null {
  const nextStart = clampMediaSeconds(Math.min(start, end), durationSec);
  const nextEnd = clampMediaSeconds(Math.max(start, end), durationSec);
  if (!(nextEnd > nextStart)) return null;
  return { start: nextStart, end: nextEnd };
}

/** Last few seconds of the projected manuscript, clamped to the new recording. */
export function manuscriptEndAudition(
  projectedEndSec: number,
  durationSec: number,
  tailSec = 3,
): { start: number; end: number } | null {
  const end = clampMediaSeconds(projectedEndSec, durationSec);
  const start = clampMediaSeconds(end - tailSec, durationSec);
  if (!(end > start)) return null;
  return { start, end };
}

export function formatOffsetMs(offsetMs: number): string {
  const sign = offsetMs < 0 ? '−' : '+';
  const abs = Math.abs(offsetMs);
  const minutes = Math.floor(abs / 60000);
  const seconds = Math.floor((abs % 60000) / 1000);
  const millis = abs % 1000;
  const clock = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  return millis === 0 ? `${sign}${clock}` : `${sign}${clock}.${String(millis).padStart(3, '0')}`;
}

interface AlignmentRowLike {
  units?: readonly TimedLike[] | undefined;
  points?: readonly PointLike[] | undefined;
  untimed: number;
  durationMs?: number | null | undefined;
}

/** Diagnosis against the same duration completion uses; falls back to the player's duration. */
export function diagnoseAlignmentRow(
  alignment: AlignmentRowLike | null,
  offsetMs: number,
  playerDurationSec: number,
): SourceAlignmentDiagnosis | null {
  if (!alignment || !(playerDurationSec > 0)) return null;
  const diagnosis = diagnoseSourceAlignment(
    alignment.units ?? [],
    alignment.points ?? [],
    offsetMs,
    alignment.durationMs ?? Math.round(playerDurationSec * 1000),
  );
  return { ...diagnosis, untimed: alignment.untimed };
}

/** Seconds of projected content outside the recording, or null when everything fits. */
export function outsideAudioBandsOf(
  layers: readonly { units: readonly TimedLike[] }[],
  playerDurationSec: number,
): { leadSec: number; tailSec: number } | null {
  const spans = layers.flatMap((layer) =>
    layer.units.flatMap((unit) =>
      unit.startMs === null || unit.endMs === null
        ? []
        : [{ startMs: unit.startMs, endMs: unit.endMs }],
    ),
  );
  const bands = outsideAudioBands(spans, Math.round(playerDurationSec * 1000));
  if (bands.leadMs === 0 && bands.tailMs === 0) return null;
  return { leadSec: bands.leadMs / 1000, tailSec: bands.tailMs / 1000 };
}
