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
  const drafts = new Set<string>();
  for (const registration of input.newLanguages) {
    if (drafts.has(registration.draftId))
      throw new FreshCreationLanguageError('language draft identity is duplicated');
    drafts.add(registration.draftId);
  }
  const used = new Set(
    [...input.objectLanguages, ...input.workingLanguages].map((row) => row.languageId),
  );
  for (const draftId of drafts)
    if (!used.has(draftId)) throw new FreshCreationLanguageError('unused language registration');
  for (const languageId of used)
    if (!drafts.has(languageId)) throw new FreshCreationLanguageError('language is missing');
}

function assertInheritedVarietyRoles(
  db: SqliteDatabase,
  parentId: string,
  draftId: string,
  lists: CreationLanguages,
) {
  const rows = db
    .prepare('SELECT role FROM project_languages WHERE language_id=?')
    .all(parentId) as { role: string }[];
  for (const [role, members] of [
    ['object', lists.objectLanguages],
    ['working', lists.workingLanguages],
  ] as const) {
    if (rows.some((row) => row.role === role) !== members.some((row) => row.languageId === draftId))
      throw new Error('language variety must inherit its parent roles');
  }
}

/** Called inside creation's transaction, after receipt replay has been checked. */
export function prepareCreationLanguages(
  db: SqliteDatabase,
  input: CreationLanguages,
  additional: LanguageSelection[] = [],
) {
  const used = new Set(
    [...input.objectLanguages, ...input.workingLanguages].map((row) => row.languageId),
  );
  const identities = new Map<string, string>();
  for (const registration of input.newLanguages) {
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
    if (registration.parentId !== undefined) {
      const parent = db
        .prepare(
          'SELECT variety_kind FROM languages WHERE id=? AND EXISTS(SELECT 1 FROM project_languages WHERE language_id=languages.id)',
        )
        .get(registration.parentId) as { variety_kind: LanguageVarietyKind | null } | undefined;
      if (!used.has(registration.parentId) || !parent) throw Error('project parent is missing');
      if (
        parent.variety_kind === 'vernacular' ||
        (parent.variety_kind === 'dialect' && registration.varietyKind !== 'vernacular')
      )
        throw Error('language variety hierarchy is invalid');
      if (registration.varietyKind !== undefined)
        assertInheritedVarietyRoles(db, registration.parentId, registration.draftId, input);
      db.prepare('UPDATE languages SET parent_id=?,variety_kind=? WHERE id=?').run(
        registration.parentId,
        registration.varietyKind ?? null,
        language.id,
      );
    }
    identities.set(registration.draftId, language.id);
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
