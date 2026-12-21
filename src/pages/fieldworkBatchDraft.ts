import { parseCaptureDate, parseCoordinates } from './desktopCaptureDraft';
import {
  planBatchTarget,
  checkBatchInput,
  type BatchRead,
  type BatchInput,
} from '../app/desktopProjectReadPageAccess';

export const fields = [
  'people',
  'genres',
  'keywords',
  'languages',
  'startDate',
  'endDate',
  'locationText',
  'coordinates',
] as const;
export type Field = (typeof fields)[number];
export type Choice = 'people' | 'genres' | 'keywords' | 'languages' | 'roles';
export type Options = Record<Choice, Map<string, string>> & {
  languagePaths: ReadonlyMap<string, { path: string }>;
};
export type Action = 'keep' | 'set' | 'clear' | 'add' | 'replace';
export type Draft = {
  actions: Partial<Record<Field, Action>>;
  people: string[];
  roles: Map<string, string[]>;
  genres: string[];
  keywords: string[];
  languages: string[];
  startDate: string;
  endDate: string;
  locationText: string;
  latitude: string;
  longitude: string;
};
export function initialDraft(): Draft {
  return {
    actions: {},
    people: [],
    roles: new Map(),
    genres: [],
    keywords: [],
    languages: [],
    startDate: '',
    endDate: '',
    locationText: '',
    latitude: '',
    longitude: '',
  };
}
export const activeFields = (draft: Draft) =>
  fields.filter((field) => (draft.actions[field] ?? 'keep') !== 'keep');
type Row = BatchRead['targets'][number];
export function fieldKey(row: Row, key: Field) {
  const capture = row.capture;
  switch (key) {
    case 'languages':
      return JSON.stringify((row.languages ?? []).map((l) => l.languageId).sort());
    case 'people':
      return JSON.stringify(
        row.relations.people.map((p) => JSON.stringify([p.personId, [...p.roles].sort()])).sort(),
      );
    case 'genres':
    case 'keywords':
      return JSON.stringify([...row.relations[key]].sort());
    case 'coordinates':
      return JSON.stringify([capture?.coordinates?.latitude, capture?.coordinates?.longitude]);
    case 'locationText':
      return capture?.locationText ?? null;
    default: {
      const date = (
        key === 'startDate' ? capture?.capturePeriod?.start : capture?.capturePeriod?.end
      )?.date;
      return JSON.stringify([date?.value, date?.precision]);
    }
  }
}
export function present(row: Row, key: Field, options: Options, unknownLanguage: string) {
  const capture = row.capture;
  switch (key) {
    case 'startDate':
      return capture?.capturePeriod?.start.date?.value;
    case 'endDate':
      return capture?.capturePeriod?.end?.date?.value;
    case 'locationText':
      return capture?.locationText;
    case 'coordinates':
      return (
        capture?.coordinates &&
        [capture.coordinates.latitude, capture.coordinates.longitude].join(', ')
      );
    case 'languages':
      return row.languages
        ?.map((l) => options.languagePaths.get(l.languageId)?.path ?? unknownLanguage)
        .join(' · ');
    case 'people':
      return row.relations.people
        .map((p) =>
          [options.people.get(p.personId), ...p.roles.map((r) => options.roles.get(r))].join(' · '),
        )
        .join(' / ');
    default:
      return row.relations[key].map((id) => options[key].get(id)).join(' · ');
  }
}
class DraftError extends Error {
  constructor(
    readonly field: Field,
    readonly reason: NonNullable<Preview['error']>,
    readonly issue?: Preview['issue'],
  ) {
    super(reason);
  }
}
function payload(data: BatchRead, draft: Draft, options: Options) {
  const patch: Record<string, unknown> = {};
  const period: Record<string, unknown> = {};
  const terms = new Set<string>();
  for (const key of activeFields(draft)) {
    const action = draft.actions[key];
    if (key === 'people' || key === 'genres' || key === 'keywords' || key === 'languages') {
      const ids = draft[key];
      if (!ids.length) throw new DraftError(key, 'incomplete');
      if (ids.some((id) => !options[key].has(id))) throw new DraftError(key, 'missing');
      if (key === 'genres' || key === 'keywords') for (const id of ids) terms.add(id);
      const values =
        key === 'people'
          ? ids.map((personId) => {
              const roles = draft.roles.get(personId) ?? [];
              for (const role of roles) {
                if (!options.roles.has(role)) throw new DraftError(key, 'missing');
                terms.add(role);
              }
              return { personId, roles };
            })
          : ids;
      patch[key] = { action, values };
    } else if (key === 'startDate' || key === 'endDate') {
      if (action === 'clear') period[key] = { action };
      else {
        const parsed = parseCaptureDate(draft[key]);
        if ('error' in parsed) throw new DraftError(key, 'invalid', parsed.error);
        if (!parsed.date) throw new DraftError(key, 'incomplete', 'requiredDate');
        period[key] = { action, value: parsed.date };
      }
      if (key === 'endDate' && action === 'set') period.range = true;
      patch.capturePeriod = period;
    } else if (action === 'clear') patch[key] = { action };
    else if (key === 'locationText') {
      if (!draft.locationText.trim()) throw new DraftError(key, 'incomplete');
      patch[key] = { action, value: draft.locationText.trim() };
    } else {
      const pair = parseCoordinates(draft);
      if ('error' in pair || !pair.coordinates)
        throw new DraftError(
          key,
          !draft.latitude.trim() || !draft.longitude.trim() ? 'incomplete' : 'invalid',
          'invalidPair',
        );
      patch[key] = { action, value: pair.coordinates };
    }
  }
  return checkBatchInput({
    operationId: 'preview',
    kind: data.kind,
    projectId: data.projectId,
    targets: data.targets.map(({ id, expectedRevision, expectedGeneration }) => ({
      id,
      expectedRevision,
      expectedGeneration,
    })),
    termRevisions: Object.fromEntries([...terms].map((id) => [id, data.termRevisions[id]])),
    patch,
  });
}
// Electron wraps the JSON error in a remote-method prefix. Never infer IDs from prose.
export function batchFailure(
  error: unknown,
  kind: BatchRead['kind'],
): { field?: Field | undefined; target?: string | undefined } {
  if (!(error instanceof Error)) return {};
  try {
    const data = JSON.parse(error.message.slice(error.message.indexOf('{')));
    if (typeof data?.code !== 'string' || typeof data.fieldPath !== 'string') return {};
    const key = data.fieldPath
      .replace(/^patch\./, '')
      .replace(/^capturePeriod\./, '')
      .split('.')[0];
    const field = fields.find((f) => f === (key === 'capturePeriod' ? 'startDate' : key));
    const target =
      data.target?.kind === kind && typeof data.target.id === 'string'
        ? String(data.target.id)
        : undefined;
    return { target, field };
  } catch {
    return {};
  }
}
export type Preview = {
  field?: Field | undefined;
  input?: BatchInput;
  changes: {
    before: Row;
    after: Row;
    id: string;
    removedPeople: string[];
    removedRoles: string[];
    fields: Field[];
  }[];
  issue?: 'invalidPair' | 'invalidDate' | 'dateFormat' | 'reversed' | 'requiredDate' | undefined;
  error?: 'missing' | 'invalid' | 'incomplete';
  target?: string;
};
export function previewBatch(data: BatchRead, draft: Draft, options: Options): Preview {
  const changes: Preview['changes'] = [];
  let target: string | undefined;
  try {
    const input = payload(data, draft, options);
    for (const row of data.targets) {
      target = row.id;
      const result = planBatchTarget(row, input.patch);
      if (!result.changed) continue;
      const removedPeople: string[] = [];
      const removedRoles: string[] = [];
      if (input.patch.people?.action === 'replace')
        for (const p of row.relations.people) {
          const next = result.relations.people.find((person) => person.personId === p.personId);
          const roles = p.roles.filter((id) => !next?.roles.includes(id));
          if (!next) removedPeople.push(options.people.get(p.personId) ?? p.personId);
          else if (roles.length > 0)
            removedRoles.push(
              [options.people.get(p.personId), ...roles.map((r) => options.roles.get(r))].join(
                ' · ',
              ),
            );
        }
      const after = { ...row, ...result };
      const diff = activeFields(draft).filter(
        (field) => fieldKey(row, field) !== fieldKey(after, field),
      );
      changes.push({ before: row, after, id: row.id, removedPeople, removedRoles, fields: diff });
    }
    return { input, changes };
  } catch (e) {
    if (e instanceof DraftError)
      return { changes: [], error: e.reason, field: e.field, issue: e.issue };
    const { field } = batchFailure(e, data.kind);
    return {
      changes: [],
      error: 'invalid',
      field,
      ...(target && (field === 'startDate' || field === 'endDate')
        ? { issue: 'reversed' as const }
        : {}),
      ...(target ? { target } : {}),
    };
  }
}
