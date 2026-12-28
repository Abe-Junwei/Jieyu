import { extname } from 'node:path';
import type Database from 'better-sqlite3';
import { getNamingPreset, namingKey } from './namingPresets';
import { assertNamingIntegrity } from './namingPresetSchema';
import { retargetNamingHistory } from './namingPresetEdits';
import { requireAssetCandidate, type AssetScope } from './projectAssetCandidates';

type Db = InstanceType<typeof Database>;
const LAST_NUMBER = 999999999;

export interface FilePreviewInput {
  candidateId: string;
  stem?: string;
}
export type FileImportIntent = { mode: 'original' } | { mode: 'manual'; stem: string };

export interface PresetPreviewInput {
  candidateId: string;
  presetId: string;
  description: string;
}
export interface PresetImportIntent {
  presetId: string;
  description: string;
  expectedRevision: number;
  number: number;
}

// Until directory membership lands, the project root is the only target.
// Compare complete names (including the suffix). SQLite NOCASE is ASCII only.
export function occupiedNames(db: Db) {
  const result = new Set<string>();
  const rows = db
    .prepare(
      `
    SELECT display_name AS name FROM project_assets WHERE deleted_at IS NULL
    UNION ALL
    SELECT json_extract(title_json, '$.und') FROM manuscripts WHERE deleted_at IS NULL
  `,
    )
    .iterate() as Iterable<{ name: string }>;
  for (const { name } of rows) result.add(namingKey(name));
  return result;
}

export function assertChangedNameFree(db: Db, previous: string, next: string) {
  if (namingKey(previous) !== namingKey(next)) assertPresetNameFree(db, next);
}

export function assertPresetNameFree(db: Db, name: string) {
  if (occupiedNames(db).has(namingKey(name))) throw Error('naming filename conflict');
}

function fileExtension(filename: string) {
  const extension = extname(filename);
  if (extension === '.' || /[\\/:*?"<>|\p{Cc}\p{Cs}]|\s$/u.test(extension))
    throw Error('naming filename invalid');
  return extension;
}

export function assertFileStem(stem: string) {
  if (
    stem === '' ||
    stem.trim() !== stem ||
    /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(stem) ||
    /[\\/:*?"<>|\p{Cc}\p{Cs}]|\.$/u.test(stem) ||
    [...stem].length > 200
  )
    throw Error('naming filename invalid');
}

function assertStemAndSuffix(stem: string, extension: string) {
  assertFileStem(stem);
  if (extension !== '' && namingKey(stem).endsWith(namingKey(extension)))
    throw Error('naming filename invalid');
}

export function assertAssetRename(db: Db, previous: string, next: string) {
  if (previous === next) return;
  const extension = fileExtension(next);
  assertStemAndSuffix(next.slice(0, next.length - extension.length).normalize('NFC'), extension);
  assertChangedNameFree(db, previous, next);
}

export function previewFileImport(
  db: Db,
  scope: AssetScope,
  input: FilePreviewInput,
): FileImportIntent & { displayName: string } {
  const { filename } = requireAssetCandidate(scope, input.candidateId);
  const extension = fileExtension(filename);
  const stem = (input.stem ?? filename.slice(0, filename.length - extension.length)).normalize(
    'NFC',
  );
  assertStemAndSuffix(stem, extension);

  const occupied = occupiedNames(db);
  let displayName = stem + extension.toLowerCase();
  if (input.stem !== undefined) {
    if (occupied.has(namingKey(displayName))) throw Error('naming filename conflict');
    return { mode: 'manual', stem, displayName };
  }
  for (let index = 2; occupied.has(namingKey(displayName)); index++) {
    const suggestion = stem + ' (' + index + ')';
    if ([...suggestion].length > 200) throw Error('naming filename invalid');
    displayName = suggestion + extension.toLowerCase();
  }
  return { mode: 'original', displayName };
}

function descriptionSuffix(text: string) {
  if (text.trim() === '') return '';
  const normalized = text
    .normalize('NFC')
    .replace(/\p{Script=Latin}/gu, (c) => c.toLowerCase())
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\p{M}-]+/gu, '_')
    .replace(/[_-]+/g, (run) => run.charAt(0))
    .replace(/^[_-]+|[_-]+$/g, '');
  if (!/[\p{L}\p{N}]/u.test(normalized)) throw Error('naming filename invalid');
  return '_' + normalized;
}

export function previewPresetImport(
  db: Db,
  scope: AssetScope,
  input: PresetPreviewInput,
): PresetImportIntent & { displayName: string } {
  const candidate = requireAssetCandidate(scope, input.candidateId);
  return previewPresetFilename(db, candidate.filename, input);
}

// A preview needs only the suffix. Import still resolves the session candidate
// and recomputes the intent through previewPresetImport before consumption.
export function previewPresetFilename(
  db: Db,
  filename: string,
  input: Pick<PresetPreviewInput, 'presetId' | 'description'>,
): PresetImportIntent & { displayName: string } {
  const extension = fileExtension(filename).toLowerCase();
  const preset = getNamingPreset(db, input.presetId);
  if (!preset.active) throw Error('naming preset inactive');
  if (preset.nextNumber > LAST_NUMBER) throw Error('naming preset exhausted');
  const suffix = descriptionSuffix(input.description);
  const occupied = occupiedNames(db);
  for (let number = preset.nextNumber; number <= LAST_NUMBER; number++) {
    const stem = preset.prefix + String(number).padStart(4, '0') + suffix;
    if (Array.from(stem).length > 200) throw Error('naming filename invalid');
    const displayName = stem + extension;
    if (!occupied.has(namingKey(displayName)))
      return {
        presetId: preset.id,
        number,
        description: input.description,
        expectedRevision: preset.revision,
        displayName,
      };
  }
  throw Error('naming preset blocked');
}

// Only called by a new import after the operation receipt lookup. Never advance
// on a submitted number alone: recompute from live metadata and the actual suffix.
export function consumeImportName(
  db: Db,
  scope: AssetScope,
  candidateId: string,
  naming: PresetImportIntent | FileImportIntent,
  displayName: string,
) {
  if (!db.inTransaction) throw Error('naming transaction required');
  if ('mode' in naming) {
    const preview = previewFileImport(
      db,
      scope,
      naming.mode === 'manual' ? { candidateId, stem: naming.stem } : { candidateId },
    );
    if (preview.displayName !== displayName) throw Error('naming preview stale');
    return;
  }
  const { presetId, description, expectedRevision, number } = naming;
  const fresh = previewPresetImport(db, scope, { candidateId, presetId, description });
  if (
    fresh.expectedRevision !== expectedRevision ||
    fresh.number !== number ||
    fresh.displayName !== displayName
  )
    throw Error('naming preview stale');
  const { prefix } = getNamingPreset(db, presetId);
  const claimed = db
    .prepare(
      `INSERT INTO naming_prefixes(prefix,preset_id,used_high) VALUES(?,?,?)
    ON CONFLICT(prefix) DO UPDATE SET used_high=excluded.used_high
    WHERE preset_id=excluded.preset_id AND used_high<excluded.used_high`,
    )
    .run(prefix, presetId, number);
  if (claimed.changes !== 1) throw Error('naming prefix conflict');
  const updated = db
    .prepare(
      `UPDATE naming_presets SET used_high=?,next_number=?,revision=revision+1,
    owned_count=(SELECT count(*) FROM naming_prefixes WHERE preset_id=?)
    WHERE id=? AND revision=? AND active=1 AND next_number<=?`,
    )
    .run(number, number + 1, presetId, presetId, expectedRevision, number);
  if (updated.changes !== 1) throw Error('naming preview stale');
  assertNamingIntegrity(db);
  const after = getNamingPreset(db, presetId);
  if (
    after.usedHigh !== number ||
    after.nextNumber !== number + 1 ||
    after.revision !== expectedRevision + 1
  )
    throw Error('naming import readback failed');
  retargetNamingHistory(scope.sessionId, after);
}
