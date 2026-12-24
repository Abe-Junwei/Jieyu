import type Database from 'better-sqlite3';
import type { LanguageDisplay } from '../../desktop/languageDisplay';
import {
  directoryLanguageIds,
  mostSpecificRoleMembers,
  parentMapFromDrafts,
  projectDirectoryLanguageIds,
  rollbackRoleAfterRemoval,
} from '../../desktop/languageRoleNormalize';
import {
  createOrthography,
  ensureProjectLanguage,
  type LanguageEnsure,
  type LanguageVarietyKind,
  type OrthographyCreate,
} from './catalog';

type SqliteDatabase = InstanceType<typeof Database>;
export interface LanguageSelection {
  languageId: string;
  orthographyId: string | null;
}
export interface InlineLanguage {
  varietyKind?: LanguageVarietyKind;
  parentId?: string;
  draftId: string;
  definition: Omit<LanguageEnsure, 'id'>;
}
export interface InlineOrthography {
  draftId: string;
  definition: OrthographyCreate;
}
export interface CreationLanguages {
  newOrthographies?: InlineOrthography[];
  objectLanguages: LanguageSelection[];
  workingLanguages: LanguageSelection[];
  newLanguages: InlineLanguage[];
  /** Project only. Listed languages change; the rest keep their saved setting. */
  languageDisplays?: LanguageDisplay[];
}

/** A fresh project database has no catalog. These failures are knowable before any directory exists. */
export class FreshCreationLanguageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FreshCreationLanguageError';
  }
}

export function assertFreshCreationLanguages(input: CreationLanguages): void {
  const drafts = new Map(input.newLanguages.map((entry) => [entry.draftId, entry]));
  if (drafts.size !== input.newLanguages.length)
    throw new FreshCreationLanguageError('language draft identity is duplicated');
  const parentById = parentMapFromDrafts(input.newLanguages);
  const objectLanguages = mostSpecificRoleMembers(input.objectLanguages, parentById);
  const workingLanguages = mostSpecificRoleMembers(input.workingLanguages, parentById);
  const used = directoryLanguageIds(
    [...objectLanguages, ...workingLanguages].map((member) => member.languageId),
    parentById,
  );
  const glottocodes = new Set<string>();
  for (const { draftId, parentId, varietyKind, definition } of drafts.values()) {
    if (definition.glottocode !== undefined) {
      const code = definition.glottocode.trim().toLowerCase();
      if (glottocodes.has(code))
        throw new FreshCreationLanguageError('language glottocode is occupied');
      glottocodes.add(code);
    }
    if (!used.has(draftId)) throw new FreshCreationLanguageError('unused language registration');
    if (parentId === undefined && varietyKind === undefined) continue;
    const parent = parentId === undefined ? undefined : drafts.get(parentId);
    if (
      !parent ||
      parentId === undefined ||
      varietyKind === undefined ||
      (varietyKind === 'dialect' ? parent.parentId !== undefined : parent.varietyKind !== 'dialect')
    )
      throw new FreshCreationLanguageError('language variety hierarchy is invalid');
    const name = definition.name.und ?? Object.values(definition.name)[0];
    if (name === undefined || name.trim() === '')
      throw new FreshCreationLanguageError('language variety name is missing');
  }
  for (const languageId of used)
    if (!drafts.has(languageId)) throw new FreshCreationLanguageError('language is missing');
  for (const { languageId } of input.languageDisplays ?? [])
    if (!used.has(languageId))
      throw new FreshCreationLanguageError('language is outside the project directory');
}

/** Called inside creation's transaction, after receipt replay has been checked. */
export function prepareCreationLanguages(
  db: SqliteDatabase,
  input: CreationLanguages,
  additional: LanguageSelection[] = [],
  freshProject = false,
  projectRoles = freshProject,
  removedLanguageIds: ReadonlySet<string> = new Set(),
) {
  if (freshProject) assertFreshCreationLanguages(input);
  const parentById = new Map(
    (
      db.prepare('SELECT id, parent_id AS parentId FROM languages').all() as {
        id: string;
        parentId: string | null;
      }[]
    ).map((row) => [row.id, row.parentId]),
  );
  for (const draft of input.newLanguages) parentById.set(draft.draftId, draft.parentId ?? null);
  const objectLanguages = projectRoles
    ? mostSpecificRoleMembers(input.objectLanguages, parentById)
    : input.objectLanguages;
  const workingLanguages = projectRoles
    ? mostSpecificRoleMembers(input.workingLanguages, parentById)
    : input.workingLanguages;
  const roleIds = [...objectLanguages, ...workingLanguages].map((row) => row.languageId);
  const used = !projectRoles
    ? new Set(roleIds)
    : freshProject
      ? directoryLanguageIds(roleIds, parentById)
      : // A newly chosen root language joins the directory with its existing varieties.
        projectDirectoryLanguageIds(
          [
            ...(
              db.prepare('SELECT language_id AS languageId FROM project_languages').all() as {
                languageId: string;
              }[]
            ).map((row) => row.languageId),
            ...roleIds.filter((id) => (parentById.get(id) ?? null) === null),
          ],
          parentById,
        );
  if (projectRoles) {
    for (const draft of input.newLanguages)
      if (
        draft.parentId === undefined &&
        [...objectLanguages, ...workingLanguages].some((row) => row.languageId === draft.draftId)
      )
        used.add(draft.draftId);
    let grew = true;
    while (grew) {
      grew = false;
      for (const draft of input.newLanguages) {
        if (used.has(draft.draftId) || draft.parentId === undefined) continue;
        if (used.has(draft.parentId)) {
          used.add(draft.draftId);
          grew = true;
        }
      }
    }
  }
  if (projectRoles)
    for (const member of [...objectLanguages, ...workingLanguages])
      if (!used.has(member.languageId))
        throw new Error('language is outside the project directory');
  for (const { languageId } of input.languageDisplays ?? [])
    if (!projectRoles || !used.has(languageId) || removedLanguageIds.has(languageId))
      throw new Error('language is outside the project directory');
  // Install parents before children even if a caller sends the local variety first.
  const registrations = [...input.newLanguages].sort(
    (a, b) => Number(a.varietyKind === 'vernacular') - Number(b.varietyKind === 'vernacular'),
  );
  const identities = new Map<string, string>();
  for (const registration of registrations) {
    if (!used.has(registration.draftId)) throw new Error('unused language registration');
    if (identities.has(registration.draftId))
      throw new Error('language draft identity is duplicated');
    const definition = registration.definition;
    const language = ensureProjectLanguage(db, {
      ...definition,
      intent: 'create',
      ...(definition.iso6393 === undefined && definition.glottocode === undefined
        ? { id: registration.draftId }
        : {}),
    });
    if (
      language.id !== registration.draftId &&
      db.prepare('SELECT id FROM languages WHERE id=?').get(registration.draftId) !== undefined
    )
      throw new Error('language draft identity conflicts');
    identities.set(registration.draftId, language.id);
  }
  for (const { draftId, parentId, varietyKind } of registrations) {
    if (parentId === undefined && varietyKind === undefined) continue;
    if (parentId === undefined || varietyKind === undefined)
      throw Error('language variety hierarchy is invalid');
    const parent = identities.get(parentId) ?? parentId;
    if (!freshProject) {
      const row = db
        .prepare('SELECT variety_kind,parent_id FROM languages WHERE id=?')
        .get(parent) as
        { variety_kind: LanguageVarietyKind | null; parent_id: string | null } | undefined;
      if (!row) throw Error('project parent is missing');
      if (
        varietyKind === 'dialect'
          ? row.parent_id !== null || row.variety_kind !== null || identities.has(parentId)
          : row.variety_kind !== 'dialect' || row.parent_id === null
      )
        throw Error('language variety hierarchy is invalid');
    }
    db.prepare('UPDATE languages SET parent_id=?,variety_kind=? WHERE id=?').run(
      parent,
      varietyKind,
      identities.get(draftId)!,
    );
  }
  const orthographies = new Map<string, string>();
  const usedOrthographies = new Set(
    [...input.objectLanguages, ...input.workingLanguages, ...additional].map(
      (row) => row.orthographyId,
    ),
  );
  for (const item of input.newOrthographies ?? []) {
    const languageId = identities.get(item.definition.languageId) ?? item.definition.languageId;
    if (
      orthographies.has(item.draftId) ||
      (!projectRoles && !usedOrthographies.has(item.draftId)) ||
      (projectRoles &&
        (!used.has(item.definition.languageId) ||
          db.prepare('SELECT id FROM languages WHERE id=?').get(languageId) === undefined))
    )
      throw new Error('unused or duplicate orthography registration');
    const created = createOrthography(db, {
      ...item.definition,
      languageId,
    });
    orthographies.set(item.draftId, created.id);
  }
  const resolve = (members: LanguageSelection[]) => {
    if (members.length === 0) throw new Error('language role must not be empty');
    const result = members.map((member) => ({
      ...member,
      orthographyId:
        member.orthographyId === null
          ? null
          : (orthographies.get(member.orthographyId) ?? member.orthographyId),
      languageId: identities.get(member.languageId) ?? member.languageId,
    }));
    if (new Set(result.map((row) => row.languageId)).size !== result.length)
      throw new Error('language is duplicated in role');
    for (const member of result) {
      if (db.prepare('SELECT id FROM languages WHERE id=?').get(member.languageId) === undefined)
        throw new Error('language is missing');
      if (
        member.orthographyId !== null &&
        db
          .prepare('SELECT id FROM orthographies WHERE id=? AND language_id=?')
          .get(member.orthographyId, member.languageId) === undefined
      )
        throw new Error('orthography language does not match');
    }
    return result;
  };
  const resolvedObject = resolve(objectLanguages);
  const resolvedWorking = resolve(workingLanguages);
  if (!projectRoles)
    return {
      objectLanguages: resolvedObject,
      workingLanguages: resolvedWorking,
      identities,
      orthographies,
      resolveMembers: resolve,
    };
  parentById.clear();
  for (const row of db.prepare('SELECT id, parent_id AS parentId FROM languages').all() as {
    id: string;
    parentId: string | null;
  }[])
    parentById.set(row.id, row.parentId);
  const previousRoles = {
    object: db
      .prepare(
        "SELECT language_id AS languageId, orthography_id AS orthographyId FROM project_languages WHERE role='object' ORDER BY sort_order",
      )
      .all() as LanguageSelection[],
    working: db
      .prepare(
        "SELECT language_id AS languageId, orthography_id AS orthographyId FROM project_languages WHERE role='working' ORDER BY sort_order",
      )
      .all() as LanguageSelection[],
  };
  const settle = (role: 'object' | 'working', members: LanguageSelection[]) => {
    let next = members;
    if (!freshProject && removedLanguageIds.size > 0) {
      const held = [...next];
      for (const row of previousRoles[role])
        if (
          removedLanguageIds.has(row.languageId) &&
          !held.some((item) => item.languageId === row.languageId)
        )
          held.push(row);
      next = rollbackRoleAfterRemoval(held, removedLanguageIds, parentById, (languageId) => {
        const prior = previousRoles[role].find((row) => row.languageId === languageId);
        return prior ?? { languageId, orthographyId: null };
      });
    }
    // Callers decide which roles move onto new children; the server keeps their explicit choice.
    return mostSpecificRoleMembers(next, parentById);
  };
  return {
    objectLanguages: settle('object', resolvedObject),
    workingLanguages: settle('working', resolvedWorking),
    languageDisplays: (input.languageDisplays ?? []).map((row) => ({
      ...row,
      languageId: identities.get(row.languageId) ?? row.languageId,
    })),
    identities,
    orthographies,
    resolveMembers: resolve,
  };
}

export function insertProjectLanguages(
  db: SqliteDatabase,
  id: string,
  lists: Pick<CreationLanguages, 'objectLanguages' | 'workingLanguages'>,
): void {
  insertLists(db, 'project_languages', 'project_id', id, lists);
}
export function insertManuscriptLanguages(
  db: SqliteDatabase,
  id: string,
  lists: Pick<CreationLanguages, 'objectLanguages' | 'workingLanguages'>,
): void {
  insertLists(db, 'manuscript_languages', 'manuscript_id', id, lists);
}
/** ADR-0204: only project-directory languages (roles, their ancestors and registered varieties) take new orthographies. */
export function assertProjectDirectoryLanguage(db: SqliteDatabase, languageId: string): void {
  if (db.prepare('SELECT 1 FROM languages WHERE id=?').get(languageId) === undefined)
    throw new Error('language is missing');
  const parentById = new Map(
    (
      db.prepare('SELECT id, parent_id AS parentId FROM languages').all() as {
        id: string;
        parentId: string | null;
      }[]
    ).map((row) => [row.id, row.parentId]),
  );
  const roles = (
    db.prepare('SELECT language_id AS languageId FROM project_languages').all() as {
      languageId: string;
    }[]
  ).map((row) => row.languageId);
  if (!projectDirectoryLanguageIds(roles, parentById).has(languageId))
    throw new Error('language is outside the project directory');
}

/** New citations use current project roles. Existing citations and this write's registrations stay. */
export function assertSelectableLanguage(
  db: SqliteDatabase,
  languageId: string,
  retained: ReadonlySet<string>,
  registering: ReadonlySet<string> = new Set(),
): void {
  if (db.prepare('SELECT 1 FROM languages WHERE id=?').get(languageId) === undefined)
    throw new Error('language is missing');
  if (retained.has(languageId) || registering.has(languageId)) return;
  if (
    db.prepare('SELECT 1 FROM project_languages WHERE language_id=?').get(languageId) === undefined
  )
    throw new Error('language is not a current project role');
}

function insertLists(
  db: SqliteDatabase,
  table: 'project_languages' | 'manuscript_languages',
  owner: 'project_id' | 'manuscript_id',
  id: string,
  lists: Pick<CreationLanguages, 'objectLanguages' | 'workingLanguages'>,
) {
  const insert = db.prepare(
    `INSERT INTO ${table} (${owner},role,language_id,orthography_id,sort_order) VALUES (?,?,?,?,?)`,
  );
  for (const [role, members] of [
    ['object', lists.objectLanguages],
    ['working', lists.workingLanguages],
  ] as const) {
    if (members.length === 0) throw new Error('language role must not be empty');
    members.forEach((member, order) =>
      insert.run(id, role, member.languageId, member.orthographyId, order),
    );
    const stored = db
      .prepare(
        `SELECT language_id AS languageId,orthography_id AS orthographyId FROM ${table} WHERE ${owner}=? AND role=? ORDER BY sort_order`,
      )
      .all(id, role) as LanguageSelection[];
    if (
      stored.length !== members.length ||
      stored.some(
        (row, index) =>
          row.languageId !== members[index]?.languageId ||
          row.orthographyId !== members[index]?.orthographyId,
      )
    )
      throw new Error('language list readback failed');
  }
}
