import type Database from 'better-sqlite3';
import { getProjectLanguage } from './catalog';
import { InvalidReadScope } from './formalRead';
import { readLanguageRemoval, type LanguageRemovalUse } from './languageRemoval';
import { getManuscript } from './manuscripts';
import { metadataLanguageRemovalUses, readMetadata } from './metadataSnapshot';
import { getProjectIdentity } from './projectIdentity';

type Db = InstanceType<typeof Database>;

// A removal preview can include private places, evidence, asset labels and trash.
// Expose blockers, never a desktop confirmation token or a retired target's identity.
function impact(use: LanguageRemovalUse) {
  const { kind, blocked, role, reason, manuscriptId, layerId } = use;
  return {
    kind,
    blocked,
    hasReplacement: use.replacement !== undefined,
    ...(role !== undefined && { role }),
    ...(reason !== undefined && { reason }),
    ...(reason !== 'trash' && manuscriptId !== undefined && { manuscriptId }),
    ...(reason !== 'trash' && layerId !== undefined && { layerId }),
  };
}

export function formalLanguageUses(db: Db, command: string, args: Record<string, string>) {
  const { ids, role, manuscriptId } = args;
  const checkRoles = command === 'metadata.languageUses';
  if (
    (!checkRoles && command !== 'metadata.languageRemoval') ||
    Object.keys(args).some(
      (k) => k !== 'ids' && !(checkRoles && (k === 'role' || k === 'manuscriptId')),
    ) ||
    Object.values(args).some(
      (v) => typeof v !== 'string' || v.trim() === '' || /[\0\uD800-\uDFFF]/u.test(v),
    ) ||
    ids === undefined ||
    !/^[^,\s]+(?:,[^,\s]+)*$/.test(ids) ||
    (role !== undefined && role !== 'object' && role !== 'working')
  )
    throw new InvalidReadScope();

  const ordered = ids.split(',').sort();
  const retiring = new Set(ordered);
  if (
    retiring.size !== ordered.length ||
    ordered.some((id) => getProjectLanguage(db, id, false) === null)
  )
    throw new InvalidReadScope();
  if (!checkRoles)
    return ordered.map((id) => ({
      id,
      uses: readLanguageRemoval(db, id, retiring).uses.map(impact),
    }));

  if (manuscriptId !== undefined && getManuscript(db, manuscriptId)?.deletedAt !== null)
    throw new InvalidReadScope();
  const id = manuscriptId ?? getProjectIdentity(db)?.id;
  if (id === undefined || id === '') throw new InvalidReadScope();
  const snapshot = readMetadata(db, manuscriptId === undefined ? 'project' : 'manuscript', id);
  const keep = (key: 'object' | 'working') =>
    snapshot[`${key}Languages`].filter(
      (member) => (role !== undefined && role !== key) || !retiring.has(member.languageId),
    );
  return metadataLanguageRemovalUses(
    db,
    snapshot,
    {
      objectLanguages: keep('object'),
      workingLanguages: keep('working'),
    },
    true,
  ).map(({ languageId, role, manuscriptId, layerId, manuscriptCount }) => ({
    languageId,
    role,
    ...(manuscriptId !== undefined && { manuscriptId }),
    ...(layerId !== undefined && { layerId }),
    ...(manuscriptCount !== undefined && { manuscriptCount }),
  }));
}
