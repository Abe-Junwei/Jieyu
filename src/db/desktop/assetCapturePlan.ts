import type { AssetCapture, CapturePatch } from './assetCapture';
import { CaptureDateError, capturePeriod, type CapturePeriod } from './capturePeriod';
function mergePeriod(current: CapturePeriod | null, patch: CapturePatch['capturePeriod']) {
  if (!patch) return current;
  const range = patch.range ?? current?.end != null;
  const start = {
    date: patch.startDate === undefined ? (current?.start.date ?? null) : patch.startDate,
    time: patch.startTime === undefined ? (current?.start.time ?? null) : patch.startTime,
  };
  const end = {
    date: patch.endDate === undefined ? (current?.end?.date ?? null) : patch.endDate,
    time: patch.endTime === undefined ? (current?.end?.time ?? null) : patch.endTime,
  };
  if (!range && (end.date !== null || end.time !== null))
    throw new CaptureDateError('clear capture end before closing range');
  return capturePeriod(
    {
      start,
      end: range ? end : null,
      estimated:
        patch.estimated === undefined ? (current?.estimated ?? false) : (patch.estimated ?? false),
      timeZone: patch.timeZone === undefined ? (current?.timeZone ?? null) : patch.timeZone,
    },
    patch.timeZone === undefined,
  );
}
export function planAssetCapture(current: AssetCapture | null, patch: CapturePatch) {
  const locationText =
    patch.locationText === undefined ? (current?.locationText ?? null) : patch.locationText;
  const coordinates =
    patch.coordinates === undefined ? (current?.coordinates ?? null) : patch.coordinates;
  const period = mergePeriod(current?.capturePeriod ?? null, patch.capturePeriod);
  if (!current && !period && !coordinates && locationText === null) return null;
  return { id: current?.id ?? '', locationText, coordinates, capturePeriod: period };
}
