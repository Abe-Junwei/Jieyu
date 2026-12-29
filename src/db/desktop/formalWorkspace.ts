import type Database from 'better-sqlite3';
import { InvalidReadScope } from './formalRead';
import { listManuscriptLaneLocks } from './layerLaneLocks';
import { listLayers } from './layers';
import { getManuscript } from './manuscripts';
import { readSourceAlignment } from './manuscriptSourceAlignment';
import { readAssetSensitivity } from './projectAssetSensitivity';
import { previewUnitFrameEdges } from './unitEdges';
import { getUnit } from './units';

type Db = InstanceType<typeof Database>;
export function formalWorkspace(db: Db, command: string, args: Record<string, string>) {
  const { manuscriptId, unitId, timeMs } = args;
  if (
    manuscriptId === undefined ||
    manuscriptId === '' ||
    getManuscript(db, manuscriptId)?.deletedAt !== null
  )
    throw new InvalidReadScope();
  const active = new Set(listLayers(db, manuscriptId).map((l) => l.id));
  if (command === 'units.previewFrameEdges') {
    if (
      Object.keys(args).length !== 3 ||
      unitId === undefined ||
      unitId === '' ||
      timeMs === undefined ||
      !/^(0|[1-9]\d*)$/.test(timeMs) ||
      !Number.isSafeInteger(Number(timeMs))
    )
      throw new InvalidReadScope();
    const unit = getUnit(db, unitId);
    if (!unit || !active.has(unit.layerId)) throw new InvalidReadScope();
    return [previewUnitFrameEdges(db, unitId, Number(timeMs))];
  }
  if (Object.keys(args).length !== 1) throw new InvalidReadScope();
  if (command === 'layers.listLaneLocks')
    return listManuscriptLaneLocks(db, manuscriptId).filter((lock) => active.has(lock.layerId));
  if (command !== 'manuscripts.readSourceAlignment') throw new InvalidReadScope();
  const pending = readSourceAlignment(db, manuscriptId, true);
  if (!pending) return [];
  const { units, points, ...summary } = pending;
  const ids = new Set(units.map((u) => u.id));
  if (units.some((u) => u.parentId !== null && !ids.has(u.parentId))) throw new InvalidReadScope();
  const hidden = readAssetSensitivity(db);
  if (
    hidden.has(summary.targetAssetId) ||
    (summary.originalAssetId !== null && hidden.has(summary.originalAssetId))
  )
    throw new InvalidReadScope();
  return [
    { kind: 'alignment', ...summary },
    ...units.map((u) => ({ kind: 'unit', ...u })),
    ...points.map((p) => ({ kind: 'point', ...p })),
  ];
}
