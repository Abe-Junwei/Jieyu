import { readAssetSensitivity } from './projectAssetSensitivity';
import type Database from 'better-sqlite3';
import { extname } from 'node:path';
import { manuscriptSource } from './manuscriptSource';
import { assertFileStem, assertPresetNameFree, occupiedNames } from './namingPresetImport';
import { namingKey } from './namingRules';

type Db = InstanceType<typeof Database>;
export interface ManuscriptPreviewInput {
  assetId: string | null;
  name?: string;
}
export interface ManuscriptNaming {
  mode: 'manual' | 'suggested' | 'prefilled';
  sourceName: string | null;
}

// The source record, not the media digest or the titles of earlier drafts,
// identifies siblings. Recycled manuscripts no longer occupy the project root.
export function previewManuscriptName(db: Db, { assetId, name }: ManuscriptPreviewInput) {
  const source = assetId === null ? null : manuscriptSource(db, assetId);
  const sourceName =
    source && !readAssetSensitivity(db, source.assetId).has(source.assetId)
      ? source.displayName
      : null;
  // A protected original may be selected, but its name must never seed a public title.
  if (source && sourceName === null && name === undefined) return { name: '', sourceName: null };
  if (name !== undefined) {
    const normalized = name.normalize('NFC');
    assertFileStem(normalized);
    assertPresetNameFree(db, normalized);
    return { name: normalized, sourceName };
  }
  if (sourceName === null) throw Error('naming filename invalid');
  const root = sourceName.slice(0, sourceName.length - extname(sourceName).length).normalize('NFC');
  const points = Array.from(root);
  const { count } = db
    .prepare('SELECT count(*) AS count FROM manuscripts WHERE asset_id=? AND deleted_at IS NULL')
    .get(assetId) as { count: number };
  const occupied = occupiedNames(db);
  for (let index = count; ; index++) {
    const suffix =
      count > 0
        ? '-' + String(index).padStart(2, '0')
        : index === 0
          ? ''
          : ' (' + (index + 1) + ')';
    const candidate = points.slice(0, 200 - suffix.length).join('') + suffix;
    assertFileStem(candidate);
    if (!occupied.has(namingKey(candidate))) return { name: candidate, sourceName };
  }
}

export function assertManuscriptName(
  db: Db,
  assetId: string | null,
  name: string,
  naming: ManuscriptNaming,
) {
  // The old form still copies the initial label. Check visibility in the same
  // transaction without introducing the new conflict policy when opted out.
  if (naming.mode === 'prefilled') {
    if (
      assetId === null ||
      manuscriptSource(db, assetId).displayName !== naming.sourceName ||
      readAssetSensitivity(db, assetId).has(assetId)
    )
      throw Error('naming preview stale');
    return;
  }
  const preview = previewManuscriptName(
    db,
    naming.mode === 'suggested' ? { assetId } : { assetId, name },
  );
  if (preview.sourceName !== naming.sourceName || preview.name !== name)
    throw Error('naming preview stale');
}
