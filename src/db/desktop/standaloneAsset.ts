import type Database from 'better-sqlite3';
import { z } from 'zod';
import {
  sharedPatch,
  rosterPatch,
  assetMetadata,
  assetMetadataPlan,
  assetMetadataMatches,
} from './standaloneAssetMetadata';
import { desktopOperations } from './operationContract';
import { publicIdentifier, publicFileName } from './formalText';
import {
  getProjectAsset,
  assertAssetTarget,
  assetFileOf,
  planAssetLanguages,
  type AssetSnapshot,
} from './projectAssets';
import { readAssetSensitivity } from './projectAssetSensitivity';
import { assetContentFile } from './projectAssetContent';
import { assertAssetFileReady } from './projectAssetReferences';
import { managedAssetPath, assertAssetFileDigest } from './projectAssetFiles';
import { assertSchemeAllowed } from './assetOrthography';
import { directTextState } from './manuscriptDirectText';
import { linkProjectAsset, patchProjectAsset } from './projectAssetOperations';

type Db = InstanceType<typeof Database>;
const id = z.string().regex(publicIdentifier);
const revision = z.int().nonnegative();
const base = { projectId: id, operationId: id, assetId: id, assetExpectedRevision: revision };
const languages = z.array(z.strictObject({ languageId: id, orthographyId: id.nullable() }));
const target = z.strictObject({ kind: z.literal('manuscript'), id });
const preview = { assetId: id, revision };
export const assetWrites = [
  {
    command: 'assets.link',
    id: 'cli.assetLink',
    resultKey: 'assetId',
    schema: z.strictObject({ ...base, target }),
    preview: { ...preview, target },
    example: {
      assetId: 'asset',
      assetExpectedRevision: 0,
      target: { kind: 'manuscript', id: 'text' },
    },
  },
  {
    command: 'assets.patch',
    id: 'cli.assetLanguages',
    resultKey: 'assetId',
    schema: z.strictObject({
      ...base,
      assetExpectedGeneration: revision,
      patch: z.union([z.strictObject({ languages }), sharedPatch, rosterPatch]),
    }),
    preview: {
      ...preview,
      before: z.union([languages, assetMetadata]),
      after: z.union([languages, assetMetadata]),
      changed: z.boolean(),
      descriptionChanged: z.boolean().optional(),
      linkCount: revision.optional(),
    },
    example: {
      assetId: 'asset',
      assetExpectedRevision: 0,
      assetExpectedGeneration: 0,
      patch: { languages: [{ languageId: 'language', orthographyId: null }] },
    },
  },
] as const;
export function checkedAsset(method: (typeof assetWrites)[number]['command'], request: unknown) {
  const access = desktopOperations[method].standaloneWrite;
  if (
    access?.method !== method ||
    access.receipt !== method ||
    access.operationId !== 'required' ||
    access.preview !== 'required'
  )
    throw Error();
  if (method === 'assets.link') {
    const { projectId, ...raw } = assetWrites[0].schema.parse(request);
    return {
      method,
      kind: method,
      projectId,
      input: desktopOperations[method].check(raw),
    } as const;
  }
  const { projectId, ...raw } = assetWrites[1].schema.parse(request);
  const patch =
    'material' in raw.patch
      ? { material: { ...raw.patch.material, newPeople: [], newTerms: [] } }
      : raw.patch;
  return {
    method,
    kind: method,
    projectId,
    input: desktopOperations[method].check({ ...raw, patch }),
  } as const;
}
type Action = ReturnType<typeof checkedAsset>;
export function assetPreview(db: Db, action: Action, folder: string) {
  const { assetId, assetExpectedRevision: revision } = action.input;
  const current = getProjectAsset(db, assetId);
  const asset = current.asset;
  if (
    asset.deleted_at !== null ||
    asset.metadata_revision !== revision ||
    !publicFileName.test(asset.display_name) ||
    readAssetSensitivity(db, assetId).has(assetId)
  )
    throw Error();
  assertAssetFileReady(db, assetFileOf(asset));
  const file = assetContentFile(db, assetId);
  const absolute = managedAssetPath(folder, file.relpath);
  assertAssetFileDigest(absolute, file.sha256);
  if (action.kind === 'assets.link') {
    const to = target.parse(action.input.target);
    assertAssetTarget(db, to);
    const state = directTextState(db, to.id);
    // Attaching a file to a direct-text manuscript would also reset its cloud permission.
    if (
      state.direct !== 0 ||
      state.pending !== 0 ||
      current.links.some((l) => l.manuscript_id === to.id)
    )
      throw Error();
    return { assetId, revision, target: to };
  }
  if (asset.lifecycle_generation !== action.input.assetExpectedGeneration) throw Error();
  if (!action.input.patch.languages)
    return {
      assetId,
      revision,
      linkCount: current.links.length,
      ...assetMetadataPlan(db, current, action.input.patch),
    };
  const before = languages.parse(current.languages),
    after = languages.parse(action.input.patch.languages);
  const changed = planAssetLanguages(db, assetId, after);
  for (const row of after) {
    if (row.orthographyId === null) continue;
    assertSchemeAllowed(file, absolute);
    if (
      db
        .prepare('SELECT 1 FROM orthographies WHERE id=? AND language_id=?')
        .get(row.orthographyId, row.languageId) === undefined
    )
      throw Error();
  }
  return { assetId, revision, before, after, changed };
}
export function saveAsset(db: Db, action: Action, folder: string) {
  assetPreview(db, action, folder);
  return action.kind === 'assets.link'
    ? linkProjectAsset(db, null, folder, action.input)
    : patchProjectAsset(db, null, folder, action.input);
}
export function assetIdentity(db: Db, action: Action, result: unknown) {
  const row = result as AssetSnapshot | null;
  const { assetId } = action.input;
  if (row?.asset?.id !== assetId) return;
  if (action.kind === 'assets.link') {
    const to = target.parse(action.input.target);
    if (!row.links.some((l) => l.manuscript_id === to.id)) return;
  } else {
    const expected = action.input.patch.languages;
    if (!expected)
      return assetMetadataMatches(db, row, action.input.patch) ? { assetId } : undefined;
    if (
      row.languages?.length !== expected.length ||
      expected.some(
        (e) =>
          row.languages?.some(
            (r) => r.languageId === e.languageId && r.orthographyId === e.orthographyId,
          ) !== true,
      )
    )
      return;
  }
  return { assetId };
}
