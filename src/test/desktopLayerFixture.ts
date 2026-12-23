import { randomUUID } from 'node:crypto';
import { readSpeakerAssignmentBasis } from '../db/desktop/speakerAssign';
import { readUnitTextDraft } from '../db/desktop/textSave';
import { prepareUnitTextEdit } from '../db/desktop/unitTextIdentity';
import { registerMediaAsset } from '../db/desktop/projectAssets';
import type Database from 'better-sqlite3';
import { ensureProjectLanguage } from '../db/desktop/catalog';
import { callDesktopSession } from '../db/desktop/desktopCall';
import { openProject } from '../db/desktop/openProject';
import { requireDesktopSession } from '../db/desktop/projectSession';
import { ensureProjectIdentity } from '../db/desktop/projectIdentity';
import { insertManuscriptLanguages, insertProjectLanguages } from '../db/desktop/projectLanguages';
import type { LayerCreate } from '../db/desktop/layers';

function fixtureRoles(db: InstanceType<typeof Database>) {
  const project = ensureProjectIdentity(db, 'Synthetic public project');
  const language = ensureProjectLanguage(db, {
    id: 'synthetic-fixture-language',
    name: { und: 'Synthetic fixture language' },
    sourceType: 'user-custom',
  });
  const roles = {
    objectLanguages: [{ languageId: language.id, orthographyId: null }],
    workingLanguages: [{ languageId: language.id, orthographyId: null }],
  };
  if (
    db.prepare('SELECT 1 FROM project_languages WHERE project_id=?').get(project.id) === undefined
  )
    insertProjectLanguages(db, project.id, roles);
  return roles;
}

/** Explicitly completes a fixture seeded through session primitives before public exchange. */
export function declareFixtureRoles(db: InstanceType<typeof Database>) {
  const roles = fixtureRoles(db);
  const manuscripts = db.prepare('SELECT id FROM manuscripts').all() as { id: string }[];
  for (const row of manuscripts)
    if (
      db.prepare('SELECT 1 FROM manuscript_languages WHERE manuscript_id=?').get(row.id) ===
      undefined
    )
      insertManuscriptLanguages(db, row.id, roles);
}

/** Explicit synthetic language for older unit/layer fixtures, using the real format-37 writer. */
export function fixtureLayerInput(
  db: InstanceType<typeof Database>,
  input: LayerCreate,
): LayerCreate {
  fixtureRoles(db);
  if (input.languageId !== undefined || input.contentType === 'point') return input;
  const language = ensureProjectLanguage(db, {
    id: 'synthetic-fixture-language',
    name: { und: 'Synthetic fixture language' },
    sourceType: 'user-custom',
  });
  return { ...input, languageId: language.id };
}
const fixtureSaveBases = new Map<string, import('../db/desktop/unitTextIdentity').UnitTextBasis>();
export function callDesktopFixture(...args: Parameters<typeof callDesktopSession>) {
  const [sessionId, method, original] = args;
  let input = original;
  // Legacy fixture setup only. Replays and concurrency tests pass their original snapshot explicitly.
  if (
    ['speakers.assign', 'speakers.clear', 'speakers.createAndAssign'].includes(method) &&
    typeof original === 'object' &&
    original !== null &&
    !('assignmentBasis' in original)
  ) {
    const raw = original as { unitIds: string[]; speakerId?: string };
    input = {
      operationId: randomUUID(),
      ...raw,
      assignmentBasis: readSpeakerAssignmentBasis(requireDesktopSession(sessionId).db, raw),
    };
  }

  if (
    (method === 'units.updateText' || method === 'units.inspectTextSave') &&
    typeof input === 'object' &&
    input !== null
  ) {
    const raw = input as {
      unitId: string;
      textLayerId?: string;
      operationId?: string;
      draftBasis?: import('../db/desktop/unitTextIdentity').UnitTextBasis;
    };
    const key = raw.operationId !== undefined ? `${sessionId}:${raw.operationId}` : null;
    const basis =
      raw.draftBasis ??
      (key !== null ? fixtureSaveBases.get(key) : undefined) ??
      prepareUnitTextEdit(requireDesktopSession(sessionId).db, raw.unitId, raw.textLayerId);
    if (key !== null && !fixtureSaveBases.has(key)) fixtureSaveBases.set(key, basis);
    input = { ...input, draftBasis: basis };
  }
  if (
    method === 'units.saveAndNext' &&
    typeof input === 'object' &&
    input !== null &&
    !('basis' in input)
  ) {
    const raw = input as { unitId: string; textLayerId?: string; operationId?: string };
    const key = raw.operationId !== undefined ? `${sessionId}:next:${raw.operationId}` : null;
    const basis =
      (key !== null ? fixtureSaveBases.get(key) : undefined) ??
      prepareUnitTextEdit(requireDesktopSession(sessionId).db, raw.unitId, raw.textLayerId);
    if (key !== null) fixtureSaveBases.set(key, basis);
    input = { ...input, basis };
  }
  return callDesktopSession(
    sessionId,
    method,
    method === 'layers.create'
      ? fixtureLayerInput(requireDesktopSession(sessionId).db, input as LayerCreate)
      : method === 'units.putTextDraft' &&
          typeof input === 'object' &&
          input !== null &&
          !('baseTextId' in input)
        ? {
            ...fixtureDraftBasis(
              requireDesktopSession(sessionId).db,
              input as { unitId: string; textLayerId?: string },
            ),
            ...input,
          }
        : input,
    args[3],
  );
}
export function openDesktopFixture(...args: Parameters<typeof openProject>) {
  const project = openProject(...args);
  return {
    ...project,
    manuscripts: {
      ...project.manuscripts,
      create: (input: Parameters<typeof project.manuscripts.create>[0]) => {
        if (input.mediaId != null) {
          const media = project.db
            .prepare('SELECT filename FROM media WHERE id=?')
            .get(input.mediaId) as { filename: string } | undefined;
          if (media) registerMediaAsset(project.db, input.mediaId, media.filename);
        }
        return project.manuscripts.create(input);
      },
    },
    layers: {
      ...project.layers,
      create: (input: LayerCreate) => project.layers.create(fixtureLayerInput(project.db, input)),
    },
  };
}

/** Raw SQL fixtures retain stable IDs needed by token/graph foreign keys. */
export function insertFixtureTranscription(
  db: InstanceType<typeof Database>,
  id: string,
  manuscriptId: string,
  now: string,
) {
  const input = fixtureLayerInput(db, {
    manuscriptId,
    key: 'tx',
    name: { und: 'Synthetic transcription' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  });
  db.transaction(() => {
    db.prepare(
      `INSERT INTO layers (id,manuscript_id,key,name_json,tier_type,content_type,language_id,sort_order,created_at,updated_at)
      VALUES (?,?,'tx',?,'time-aligned','transcription',?,0,?,?)`,
    ).run(id, manuscriptId, JSON.stringify(input.name), input.languageId, now, now);
    db.prepare('INSERT INTO layer_languages (layer_id,language_id,sort_order) VALUES (?,?,0)').run(
      id,
      input.languageId,
    );
  })();
}

/** Raw graph fixtures keep stable media/source IDs, including recoverable deleted media. */
export function insertFixtureMediaAsset(db: InstanceType<typeof Database>, mediaId: string): void {
  db.prepare(
    `INSERT INTO project_assets(id,media_id,media_qualification_status,display_name,created_at,updated_at)
    SELECT id,id,'ready',filename,created_at,created_at FROM media WHERE id=?`,
  ).run(mediaId);
}

function fixtureDraftBasis(
  db: InstanceType<typeof Database>,
  input: { unitId: string; textLayerId?: string },
) {
  const prior = readUnitTextDraft(db, input.unitId, input.textLayerId);
  if (!prior) return prepareUnitTextEdit(db, input.unitId, input.textLayerId);
  const {
    baseBody,
    baseTextId,
    baseFormRevision,
    baseLayerLanguageBasis,
    baseRole,
    basisNeedsReview,
  } = prior;
  return {
    baseBody,
    baseTextId,
    baseFormRevision,
    baseLayerLanguageBasis,
    baseRole,
    basisNeedsReview,
  };
}
