import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { readCapturePeriod, type CaptureDate, type CapturePeriod } from './capturePeriod';

import { planAssetCapture } from './assetCapturePlan';
type Sqlite = InstanceType<typeof Database>;
type Coordinates = { latitude: number; longitude: number };
export type CapturePatch = {
  locationText?: string | null;
  coordinates?: Coordinates | null;
  capturePeriod?: {
    startDate?: CaptureDate | null;
    endDate?: CaptureDate | null;
    startTime?: string | null;
    endTime?: string | null;
    range?: boolean;
    estimated?: boolean | null;
    timeZone?: string | null;
  };
};
export type AssetCapture = {
  id: string;
  locationText: string | null;
  coordinates: Coordinates | null;
  capturePeriod: CapturePeriod | null;
};
export function readAssetCapture(db: Sqlite, assetId: string): AssetCapture | null {
  const row = db
    .prepare(
      'SELECT id,location_text,latitude,longitude,capture_period_json FROM fieldwork_metadata WHERE asset_id=?',
    )
    .get(assetId) as
    | {
        id: string;
        location_text: string | null;
        latitude: number | null;
        longitude: number | null;
        capture_period_json: string | null;
      }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    locationText: row.location_text,
    coordinates:
      row.latitude === null ? null : { latitude: row.latitude, longitude: row.longitude! },
    capturePeriod: readCapturePeriod(row.capture_period_json),
  };
}
export function mergeAssetCapture(current: AssetCapture | null, patch: CapturePatch) {
  const next = planAssetCapture(current, patch);
  return !current && next ? { ...next, id: randomUUID() } : next;
}
export function writeAssetCapture(
  db: Sqlite,
  assetId: string,
  before: AssetCapture | null,
  next: AssetCapture | null,
) {
  if (JSON.stringify(before) === JSON.stringify(next)) return false;
  if (before && next && before.id !== next.id) throw new Error('capture identity conflict');
  if (!next)
    db.prepare('DELETE FROM fieldwork_metadata WHERE asset_id=? AND id=?').run(assetId, before!.id);
  else {
    const values = [
      next.locationText,
      next.coordinates?.latitude ?? null,
      next.coordinates?.longitude ?? null,
      next.capturePeriod ? JSON.stringify(next.capturePeriod) : null,
      assetId,
      next.id,
    ];
    if (before)
      db.prepare(
        'UPDATE fieldwork_metadata SET location_text=?,latitude=?,longitude=?,capture_period_json=? WHERE asset_id=? AND id=?',
      ).run(...values);
    else
      db.prepare(
        'INSERT INTO fieldwork_metadata(location_text,latitude,longitude,capture_period_json,asset_id,id) VALUES(?,?,?,?,?,?)',
      ).run(...values);
  }
  return true;
}
