import { queryLabel, queryFileName } from './queryText';
import { z } from 'zod';

const id = z.string().regex(/\S/);
const title = z.strictObject({ und: queryLabel });
const revision = z.int().nonnegative();
const label = z.record(z.string(), queryLabel);
const language = z.strictObject({ languageId: id, orthographyId: id.nullable() });
const metadata = {
  id,
  title,
  revision,
  description: queryLabel.nullable(),
  objectLanguages: z.array(language),
  workingLanguages: z.array(language),
};
const languageDisplay = z.strictObject({
  languageId: id,
  mode: z.enum(['root', 'path', 'custom']),
  customValue: queryLabel.nullable(),
});
const relations = z.strictObject({
  people: z.array(z.strictObject({ personId: id, roles: z.array(id) })),
  genres: z.array(id),
  keywords: z.array(id),
});
const host = z.strictObject({
  layerId: id,
  hostLayerId: id,
  linkType: z.enum(['direct', 'free', 'literal', 'pedagogical']),
  isPreferred: z.boolean(),
  sortOrder: z.int(),
});
const layer = z.strictObject({
  id,
  manuscriptId: id,
  key: queryLabel,
  name: label,
  tierType: z.enum([
    'time-aligned',
    'time-subdivision',
    'symbolic-subdivision',
    'symbolic-association',
  ]),
  contentType: z.enum(['transcription', 'translation', 'gloss', 'pos', 'note', 'custom', 'point']),
  languageId: id.nullable(),
  orthographyId: id.nullable(),
  orthographyName: label.nullable(),
  orthographyScriptTag: queryLabel.nullable(),
  parentId: id.nullable(),
  modality: z.enum(['text', 'audio']),
  sortOrder: z.int(),
  isDefault: z.boolean(),
  bridgeId: id.nullable(),
  dataCategory: queryLabel.nullable(),
  delimiter: queryLabel.nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
const layerView = z.strictObject({
  editRevision: z.string().regex(/^[a-f0-9]{64}$/),
  metadata: layer,
  languageUses: z.array(id),
  members: z.array(language),
  hosts: z.array(host),
});
const range = z.strictObject({
  id,
  start: z.int().nonnegative(),
  end: z.int().nonnegative(),
  side: z.enum(['actual', 'target']),
  selected: queryLabel,
  counterpart: queryLabel.nullable(),
  needsReview: z.boolean(),
});
const forms = z.strictObject({
  textId: id,
  body: queryLabel,
  revision,
  ranges: z.array(range),
});
export const detailItems = {
  'project.get': z.strictObject({ id, title, createdAt: z.string(), updatedAt: z.string() }),
  'project.metadata.get': z.strictObject({
    ...metadata,
    kind: z.literal('project'),
    lifecycleGeneration: z.null(),
    languageDisplays: z.array(languageDisplay),
  }),
  'manuscripts.metadata.get': z.strictObject({
    ...metadata,
    kind: z.literal('manuscript'),
    lifecycleGeneration: revision,
    createdAt: z.string(),
    source: z.strictObject({ assetId: id, displayName: queryFileName }).nullable(),
    relations,
  }),
  'layers.metadata.get': layerView,
  'units.record.get': z.strictObject({
    manuscriptId: id,
    unitId: id,
    unitLayerId: id,
    textLayerId: id,
    textId: id.nullable(),
    ungrammatical: z.union([z.boolean(), z.literal('suspect')]),
    actualForm: queryLabel.nullable(),
    targetForm: queryLabel.nullable(),
    forms: forms.nullable(),
  }),
};
