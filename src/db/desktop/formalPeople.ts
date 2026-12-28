import { publicIdentifier, publicLabel } from './formalText';
import type Database from 'better-sqlite3';
import { InvalidReadScope } from './formalRead';
import { participantDirectory, participantDetail } from './participantRead';
import { readAssetSensitivity } from './projectAssetSensitivity';
import type { ParticipantRow } from './participantTypes';

type Db = InstanceType<typeof Database>;
const fold = (s: string) => s.trim().normalize('NFKC').toLowerCase();

function visible(label: string | null) {
  return label !== null && publicLabel.test(label) ? label : null;
}

function valid(value: string) {
  return typeof value === 'string' && value.trim() !== '' && !/[\0\uD800-\uDFFF]/u.test(value);
}

// Match ParticipantWorkspace only against the names visible in the directory.
// In particular, never use participantDetail.data.fields.name for lookup or display.
function matches(row: ParticipantRow, group: string, query: string) {
  if (
    query !== '' &&
    ![row.code, row.name, row.pseudonym].some(
      (v) => v !== null && v !== '' && fold(v).includes(query),
    )
  )
    return false;
  if (group === 'all') return true;
  if (row.restricted) return false;
  if (group === 'unassigned') return row.roles.length === 0;
  if (group === 'materials')
    return row.roles.length > 0 && row.roles.every((r) => r.materialOnly === true);
  return row.roles.some((r) => 'role/' + r.id === group);
}

function summary(row: ParticipantRow) {
  const { id, code, name, pseudonym, restricted } = row;
  return {
    id,
    code: visible(code) ?? '',
    name: visible(name),
    pseudonym: visible(pseudonym),
    restricted,
    roles: row.roles
      .filter((role) => publicIdentifier.test(role.id))
      .map(({ id, label, builtin, materialOnly }) => ({
        id,
        label: visible(label) ?? '',
        builtin,
        materialOnly: materialOnly === true,
      })),
  };
}

function profile(db: Db, row: ParticipantRow) {
  if (row.restricted) return null;
  // An independent read has no session history. Discard the editor's reference
  // flag, candidate lists, raw identity and proof file identifiers.
  const { data, materials, durationMs } = participantDetail(db, '', row.id);
  const { consentStatus } = data.fields;
  if (consentStatus !== null && consentStatus !== 'granted') return null;
  const sensitive = readAssetSensitivity(db);
  return {
    consentStatus,
    projectRoles: data.projectRoles.filter((id) => publicIdentifier.test(id)),
    languages: data.languages
      .filter(
        ({ id, languageId }) =>
          publicIdentifier.test(id) && (languageId === null || publicIdentifier.test(languageId)),
      )
      .map(({ id, languageId, externalLabel, relationship, fromChildhood }) => ({
        id,
        languageId,
        externalLabel: visible(externalLabel),
        relationship: visible(relationship),
        fromChildhood,
      })),
    evidence: data.evidence.map(({ startMs, endMs }) => ({ startMs, endMs })),
    durationMs,
    materials: materials
      .filter(
        (m) => publicIdentifier.test(m.id) && (m.kind === 'manuscript' || !sensitive.has(m.id)),
      )
      .map(({ id, kind, roles, spoken, addressed, durationMs, unknownTime }) => ({
        id,
        kind,
        roleIds: roles.map((role) => role.id).filter((id) => publicIdentifier.test(id)),
        spoken,
        addressed,
        durationMs,
        unknownTime: unknownTime === true,
      })),
  };
}

export function formalPeople(db: Db, command: string, args: Record<string, string>) {
  if (Object.values(args).some((value) => !valid(value))) throw new InvalidReadScope();
  if (command === 'participants.directory') {
    const { group = 'all', query = '' } = args;
    if (
      Object.keys(args).some((key) => key !== 'group' && key !== 'query') ||
      !/^(?:all|materials|unassigned|role\/\S+)$/.test(group)
    )
      throw new InvalidReadScope();
    const term = fold(query);
    return participantDirectory(db)
      .filter((row) => publicIdentifier.test(row.id))
      .map(summary)
      .filter((row) => matches(row, group, term));
  }
  if (
    command !== 'participants.detail' ||
    !Object.hasOwn(args, 'participantId') ||
    Object.keys(args).length !== 1
  )
    throw new InvalidReadScope();
  const row = participantDirectory(db).find((row) => row.id === args.participantId);
  if (!row || !publicIdentifier.test(row.id)) throw new InvalidReadScope();
  return [{ ...summary(row), profile: profile(db, row) }];
}
