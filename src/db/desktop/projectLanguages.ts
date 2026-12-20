import type Database from 'better-sqlite3';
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
  const roles = [input.objectLanguages, input.workingLanguages].map(
    (members) => new Set(members.map((member) => member.languageId)),
  );
  const used = new Set(roles.flatMap((members) => [...members]));
  const siblingNames = new Map<string, Set<string>>();
  for (const { draftId, parentId, varietyKind, definition } of drafts.values()) {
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
    const names = siblingNames.get(parentId) ?? new Set<string>();
    const name = definition.name.und ?? Object.values(definition.name)[0];
    if (name === undefined)
      throw new FreshCreationLanguageError('language variety name is missing');
    if (names.has(name)) throw new FreshCreationLanguageError('duplicate language variety name');
    names.add(name);
    siblingNames.set(parentId, names);
    if (roles.some((members) => members.has(parentId) !== members.has(draftId)))
      throw new FreshCreationLanguageError('language variety must inherit its parent roles');
  }
  for (const languageId of used)
    if (!drafts.has(languageId)) throw new FreshCreationLanguageError('language is missing');
}

function assertInheritedVarietyRoles(parentId: string, draftId: string, lists: CreationLanguages) {
  for (const members of [lists.objectLanguages, lists.workingLanguages]) {
    if (
      members.some((row) => row.languageId === parentId) !==
      members.some((row) => row.languageId === draftId)
    )
      throw new Error('language variety must inherit its parent roles');
  }
}

/** Called inside creation's transaction, after receipt replay has been checked. */
export function prepareCreationLanguages(
  db: SqliteDatabase,
  input: CreationLanguages,
  additional: LanguageSelection[] = [],
  freshProject = false,
) {
  if (freshProject) assertFreshCreationLanguages(input);
  const used = new Set(
    [...input.objectLanguages, ...input.workingLanguages].map((row) => row.languageId),
  );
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
    const language = ensureProjectLanguage(
      db,
      {
        ...definition,
        ...(definition.iso6393 === undefined && definition.glottocode === undefined
          ? { id: registration.draftId }
          : {}),
      },
      undefined,
      'create',
    );
    if (
      language.id !== registration.draftId &&
      db.prepare('SELECT id FROM languages WHERE id=?').get(registration.draftId) !== undefined
    )
      throw new Error('language draft identity conflicts');
    identities.set(registration.draftId, language.id);
  }
  for (const { draftId, parentId, varietyKind } of registrations) {
    if (parentId === undefined) continue;
    if (!freshProject) {
      const parent = db
        .prepare('SELECT variety_kind,parent_id FROM languages WHERE id=?')
        .get(parentId) as
        { variety_kind: LanguageVarietyKind | null; parent_id: string | null } | undefined;
      const pendingParent = identities.get(parentId);
      if (
        !used.has(parentId) ||
        !parent ||
        (pendingParent !== undefined &&
          (pendingParent !== parentId ||
            varietyKind !== 'vernacular' ||
            parent.variety_kind !== 'dialect' ||
            parent.parent_id === null))
      )
        throw Error('project parent is missing');
      if (
        (varietyKind === 'vernacular' && parent.variety_kind !== 'dialect') ||
        (varietyKind === 'dialect' && parent.parent_id !== null) ||
        parent.variety_kind === 'vernacular' ||
        (parent.variety_kind === 'dialect' && varietyKind !== 'vernacular')
      )
        throw Error('language variety hierarchy is invalid');
      if (varietyKind !== undefined) assertInheritedVarietyRoles(parentId, draftId, input);
    }
    db.prepare('UPDATE languages SET parent_id=?,variety_kind=? WHERE id=?').run(
      freshProject ? identities.get(parentId)! : parentId,
      varietyKind ?? null,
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
    if (!usedOrthographies.has(item.draftId) || orthographies.has(item.draftId))
      throw new Error('unused or duplicate orthography registration');
    const created = createOrthography(db, {
      ...item.definition,
      languageId: identities.get(item.definition.languageId) ?? item.definition.languageId,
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
  return {
    objectLanguages: resolve(input.objectLanguages),
    workingLanguages: resolve(input.workingLanguages),
    identities,
    orthographies,
    resolveMembers: resolve,
  };
}

export function insertProjectLanguages(
  db: SqliteDatabase,
  id: string,
  lists: Omit<CreationLanguages, 'newLanguages'>,
): void {
  insertLists(db, 'project_languages', 'project_id', id, lists);
}
export function insertManuscriptLanguages(
  db: SqliteDatabase,
  id: string,
  lists: Omit<CreationLanguages, 'newLanguages'>,
): void {
  insertLists(db, 'manuscript_languages', 'manuscript_id', id, lists);
}
function insertLists(
  db: SqliteDatabase,
  table: 'project_languages' | 'manuscript_languages',
  owner: 'project_id' | 'manuscript_id',
  id: string,
  lists: Omit<CreationLanguages, 'newLanguages'>,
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
