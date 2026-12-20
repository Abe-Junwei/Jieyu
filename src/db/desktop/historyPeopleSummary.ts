import { isDeepStrictEqual } from 'node:util';
import type Database from 'better-sqlite3';
import type { ParticipantUndo } from './participantWrite';
import { profileFields, type ProfileField } from './personFieldNames';
import type { SessionEdit } from './sessionEdit';
import type { SpeakerAssignUndo } from './speakerAssign';
import { equalRecipients } from './unitRecipients';

type Identity = { code: string; alias?: string };
type Area = 'basic' | 'languages' | 'roles' | 'consent' | 'custom';

export interface HistoryPeopleSummary {
  action:
    | 'create'
    | 'edit'
    | 'delete'
    | 'assignSpeaker'
    | 'clearSpeaker'
    | 'assignRecipients'
    | 'clearRecipients'
    | 'everyone'
    | 'unknown'
    | 'reassign';
  identities: Identity[];
  areas: Area[];
  proof?: 'import' | 'link' | 'unlink' | 'update';
  segments: number[];
  segmentCount: number;
}

function area(key: ProfileField | 'catalogLanguages' | 'projectRoles'): Area {
  if (key === 'catalogLanguages') return 'languages';
  if (key === 'projectRoles') return 'roles';
  if (key.startsWith('consent') || key === 'accessRights') return 'consent';
  return 'basic';
}

function profileChanges(undo: ParticipantUndo, summary: HistoryPeopleSummary) {
  const a = undo.before?.data;
  const b = undo.after?.data;
  if (!b) return;
  const areas = new Set<Area>();
  for (const key of profileFields) {
    if (!isDeepStrictEqual(a?.fields[key] ?? null, b.fields[key] ?? null)) areas.add(area(key));
  }
  if (!isDeepStrictEqual(a?.languages ?? [], b.languages)) areas.add('languages');
  if (!isDeepStrictEqual(a?.projectRoles ?? [], b.projectRoles ?? [])) areas.add('roles');
  if (!isDeepStrictEqual(a?.fieldValues ?? {}, b.fieldValues)) areas.add('custom');
  const order: Area[] = ['basic', 'languages', 'roles', 'consent', 'custom'];
  summary.areas = order.filter((key) => areas.has(key));
  const previous = a?.evidence ?? [];
  if (undo.imports.length > 0) summary.proof = 'import';
  else if (!isDeepStrictEqual(previous, b.evidence)) {
    const added = b.evidence.some((x) => !previous.some((y) => y.assetId === x.assetId));
    const removed = previous.some((x) => !b.evidence.some((y) => y.assetId === x.assetId));
    summary.proof = added === removed ? 'update' : added ? 'link' : 'unlink';
  }
}

function assignment(undo: SpeakerAssignUndo): {
  action: HistoryPeopleSummary['action'];
  ids: string[];
} {
  // Only changed roots are targets. Descendants copy the parent's assignment.
  const roots = undo.after.filter((row) => row.parentUnitId === null);
  const first = roots[0]!;
  const speaker = undo.units.some(
    (row, i) => row.parentUnitId === null && row.speakerId !== undo.after[i]!.speakerId,
  );
  const recipients = undo.units.some(
    (row, i) => row.parentUnitId === null && !equalRecipients(row, undo.after[i]!),
  );
  if (speaker && recipients) {
    const moved = first.speakerId ?? undo.units.find((r) => r.id === first.id)?.speakerId;
    return { action: 'reassign', ids: moved != null ? [moved] : [] };
  }
  if (speaker)
    return first.speakerId !== null
      ? { action: 'assignSpeaker', ids: [first.speakerId] }
      : { action: 'clearSpeaker', ids: [] };
  if (first.audience !== null) return { action: first.audience, ids: [] };
  if (roots.every((row) => row.recipientIds.length === 0))
    return { action: 'clearRecipients', ids: [] };
  return {
    action: 'assignRecipients',
    ids: roots.every((row) => equalRecipients(row, first)) ? first.recipientIds : [],
  };
}

type IdentityRecord = {
  code: string;
  alias: string | null;
  notes_json: string | null;
  phone: string | null;
} & Record<string, string | null>;

// Compare inside the writer. Cache only the allowed display values, never the private fields.
function displayIdentity(row: IdentityRecord): Identity | null {
  const { code, alias, notes_json, ...privateFields } = row;
  const normalize = (value: string) =>
    value
      .normalize('NFKC')
      .replace(/[\s\p{Cf}]/gu, '')
      .toUpperCase();
  const protectedValues = new Set(
    [
      ...Object.values(privateFields),
      ...Object.values(notes_json !== null ? JSON.parse(notes_json) : {}),
    ]
      .filter((value): value is string => typeof value === 'string')
      .map(normalize),
  );
  const phone = row.phone?.normalize('NFKC').replace(/\D/g, '');
  const safe = (value: string) => {
    const key = normalize(value);
    return (
      key !== '' &&
      !protectedValues.has(key) &&
      !/[\\/@]/.test(key) &&
      !/[\n\r]/.test(value) &&
      (phone === undefined || phone === '' || phone !== key.replace(/[\p{P}\p{S}]/gu, ''))
    );
  };
  if (!safe(code)) return null;
  return alias !== null && safe(alias) && normalize(alias) !== normalize(code)
    ? { code, alias }
    : { code };
}

// Current permission determines the whole stack, including steps awaiting redo.
export function historyPeopleReader(db: InstanceType<typeof Database>) {
  const identities = new Map<string, Identity | null>();
  const person = db.prepare(`
    SELECT code, name, phone, email, other_contact, address, background_note, notes_json,
      consent_method, consent_note, consent_conditions, consent_date,
      CASE WHEN (access_rights IS NULL OR access_rights='open')
        AND (consent_status IS NULL OR consent_status='granted')
        THEN pseudonym END AS alias
    FROM speakers WHERE id=?
      AND (access_rights IS NULL OR access_rights IN ('open','restricted','confidential'))
      AND (consent_status IS NULL OR consent_status IN ('granted','refused','withdrawn'))`);
  const resolve = (id: string) => {
    if (!identities.has(id)) {
      const row = person.get(id) as IdentityRecord | undefined;
      identities.set(id, row ? displayIdentity(row) : null);
    }
    return identities.get(id);
  };
  const position =
    db.prepare(`SELECT u.sort_order+1 AS n FROM units u JOIN layers l ON u.layer_id=l.id
      WHERE u.id=? AND u.parent_unit_id IS NULL AND l.manuscript_id=? AND l.deleted_at IS NULL`);
  return (edit: SessionEdit): HistoryPeopleSummary | undefined => {
    if (edit.kind !== 'speaker' && edit.kind !== 'assign' && edit.kind !== 'participant') return;
    const summary: HistoryPeopleSummary = {
      action: 'edit',
      areas: [],
      identities: [],
      segments: [],
      segmentCount: 0,
    };
    if (edit.kind === 'assign') {
      const u = edit.undo;
      const { action, ids } = assignment(u);
      summary.action = action;
      const people = ids.map(resolve);
      if (people.every((p) => p != null)) summary.identities = people;
      summary.segmentCount = u.rootUnitIds.length;
      // The panel only enumerates up to six segments. Keep large batches count-only.
      if (summary.segmentCount > 6) return summary;
      // Assign frames keep IDs, not ordinals. Never guess an absent segment's position.
      const numbers = u.rootUnitIds.map(
        (id) => (position.get(id, u.manuscriptId) as { n: number } | undefined)?.n,
      );
      if (numbers.every((n): n is number => n !== undefined && Number.isSafeInteger(n) && n > 0))
        summary.segments = numbers.sort((a, b) => a - b);
      return summary;
    }
    const identity = resolve(edit.undo.id);
    if (identity) summary.identities = [identity];
    if (edit.kind === 'participant') {
      summary.action = !edit.undo.before ? 'create' : !edit.undo.after ? 'delete' : 'edit';
      if (identity) profileChanges(edit.undo, summary);
    } else if ('created' in edit.undo) summary.action = 'create';
    else if (identity)
      summary.areas = [...new Set(edit.undo.changes.map((delta) => area(delta.field)))];
    return summary;
  };
}
