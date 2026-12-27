import type Database from 'better-sqlite3';
import { InvalidReadScope } from './formalRead';
import { listLayers } from './layers';
import { getManuscript } from './manuscripts';
import { listRecordings } from './recordingClips';
import { listTranscriptionTargets, planTranscription } from './recordingTarget';

type Db = InstanceType<typeof Database>;

function valid(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '' && !/[\0\uD800-\uDFFF]/u.test(value);
}

// Recording files can be standalone attachments. A sensitive alias in any of
// the three material stores protects the original even without an asset link.
function clips(db: Db, layerId: string, hostLayerId: string) {
  const rows = db
    .prepare(
      `
    SELECT a.id, u.layer_id AS host, f.state = 'ready' AND f.sha256 NOT IN (
      SELECT COALESCE(m.sha256, original.sha256, s.sha256)
      FROM asset_sensitivity c JOIN project_assets p ON p.id = c.asset_id
      LEFT JOIN media m ON m.id = p.media_id
      LEFT JOIN attachment_files original ON original.id = p.file_id
      LEFT JOIN project_source_files s ON s.id = p.source_file_id
    ) AS visible
    FROM unit_text_audios a JOIN unit_texts t ON t.id = a.unit_text_id
    JOIN units u ON u.id = t.unit_id JOIN attachment_files f ON f.id = a.file_id
    WHERE t.layer_id = ?`,
    )
    .all(layerId) as { id: string; host: string; visible: number }[];
  if (rows.some((row) => row.host !== hostLayerId)) throw new InvalidReadScope();
  const allowed = new Set(rows.filter((row) => row.visible === 1).map((row) => row.id));
  return listRecordings(db, layerId).filter((clip) => allowed.has(clip.id));
}

export function formalRecordings(db: Db, command: string, args: Record<string, string>) {
  const { manuscriptId, layerId, unitId, targetLayerId } = args;
  const plan = command === 'recordings.planTranscription';
  if (
    (!plan && command !== 'recordings.list' && command !== 'recordings.listTargets') ||
    Object.keys(args).length !== (plan ? 4 : 2) ||
    !valid(manuscriptId) ||
    !valid(layerId) ||
    getManuscript(db, manuscriptId)?.deletedAt !== null
  )
    throw new InvalidReadScope();
  const layers = listLayers(db, manuscriptId);
  if (!layers.some((layer) => layer.id === layerId && layer.modality === 'audio'))
    throw new InvalidReadScope();
  let listed;
  try {
    listed = listTranscriptionTargets(db, layerId);
  } catch {
    throw new InvalidReadScope();
  }
  const { hostLayerId, contentType, targets } = listed;
  if (
    !layers.some(
      (layer) =>
        layer.id === hostLayerId && layer.modality === 'text' && layer.tierType === 'time-aligned',
    )
  )
    throw new InvalidReadScope();
  const scope = { manuscriptId, layerId, hostLayerId };
  if (command === 'recordings.listTargets') {
    return targets.map(({ id, name, tierType, host }) => ({
      ...scope,
      contentType,
      id,
      name,
      tierType,
      host,
    }));
  }
  const visible = clips(db, layerId, hostLayerId);
  if (!plan) return visible.map(({ id, unitId }) => ({ ...scope, id, unitId }));
  if (!valid(unitId) || !valid(targetLayerId) || !visible.some((clip) => clip.unitId === unitId))
    throw new InvalidReadScope();
  try {
    const result = planTranscription(db, { unitId, audioLayerId: layerId, targetLayerId });
    return [{ ...scope, sourceUnitId: unitId, ...result }];
  } catch {
    // Never expose draft or pending-alignment details through the error channel.
    throw new InvalidReadScope();
  }
}
