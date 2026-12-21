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
export type Options = Record<Choice, Map<string, string>>;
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
export function present(row: Row, key: Field, options: Options) {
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
        ?.map((l) => options.languages.get(l.languageId) ?? l.languageId)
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
function payload(data: BatchRead, draft: Draft, options: Options) {
  const patch: Record<string, unknown> = {};
  const period: Record<string, unknown> = {};
  const terms = new Set<string>();
  for (const key of activeFields(draft)) {
    const action = draft.actions[key];
    if (key === 'people' || key === 'genres' || key === 'keywords' || key === 'languages') {
      const ids = draft[key];
      if (!ids.length) throw Error('incomplete');
      if (ids.some((id) => !options[key].has(id))) throw Error('missing');
      if (key === 'genres' || key === 'keywords') for (const id of ids) terms.add(id);
      const values =
        key === 'people'
          ? ids.map((personId) => {
              const roles = draft.roles.get(personId) ?? [];
              for (const role of roles) {
                if (!options.roles.has(role)) throw Error('missing');
                terms.add(role);
              }
              return { personId, roles };
            })
          : ids;
      patch[key] = { action, values };
    } else if (key === 'startDate' || key === 'endDate') {
      const value = draft[key].trim();
      if (action === 'set' && !value) throw Error('incomplete');
      period[key] =
        action === 'clear'
          ? { action }
          : {
              action,
              value: { value, precision: ['year', 'month', 'day'][value.split('-').length - 1] },
            };
      if (key === 'endDate' && action === 'set') period.range = true;
      patch.capturePeriod = period;
    } else if (action === 'clear') patch[key] = { action };
    else if (key === 'locationText') {
      if (!draft.locationText.trim()) throw Error('incomplete');
      patch[key] = { action, value: draft.locationText.trim() };
    } else {
      const [latitude, longitude] = [draft.latitude, draft.longitude].map((value) => {
        if (!value.trim()) throw Error('incomplete');
        if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value.trim())) throw Error('invalid');
        return Number(value);
      });
      patch[key] = { action, value: { latitude, longitude } };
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
export type Preview = {
  input?: BatchInput;
  changes: { id: string; removed: string[]; fields: Field[] }[];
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
      const removed: string[] = [];
      if (input.patch.people?.action === 'replace')
        for (const p of row.relations.people) {
          const next = result.relations.people.find((person) => person.personId === p.personId);
          const roles = p.roles.filter((id) => !next?.roles.includes(id));
          if (!next || roles.length > 0)
            removed.push(
              [options.people.get(p.personId), ...roles.map((r) => options.roles.get(r))].join(
                ' · ',
              ),
            );
        }
      const after = { ...row, ...result };
      const diff = activeFields(draft).filter(
        (field) => (present(row, field, options) ?? '') !== (present(after, field, options) ?? ''),
      );
      changes.push({ id: row.id, removed, fields: diff });
    }
    return { input, changes };
  } catch (e) {
    const message = e instanceof Error ? e.message : '';
    return {
      changes: [],
      error: message === 'missing' || message === 'incomplete' ? message : 'invalid',
      ...(target ? { target } : {}),
    };
  }
}
