import '../styles/pages/desktop-fieldwork.css';
import { DateInput } from '../components/ui/DateInput';
import { useState } from 'react';
import { t, type Locale, useLocale } from '../i18n';
import type { BatchRead } from '../app/desktopProjectReadPageAccess';
import {
  fields,
  fieldKey,
  present,
  type Action,
  type Choice,
  type Draft,
  type Field,
  type Options,
  type Preview,
} from './fieldworkBatchDraft';
export function fieldTitle(locale: Locale, key: Field) {
  const keys = {
    people: 'app.batch.people',
    genres: 'app.material.genre',
    keywords: 'app.material.keyword',
    languages: 'app.batch.languages',
    startDate: 'app.batch.dates',
    endDate: 'app.metadata.endDate',
    locationText: 'app.metadata.place',
    coordinates: 'app.metadata.coords',
  } as const;
  return t(locale, keys[key]);
}
type Props = { data: BatchRead; draft: Draft; options: Options; change: (next: Draft) => void };
function toggle(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id];
}
function Choices({ field, draft, options, change }: Props & { field: Exclude<Choice, 'roles'> }) {
  const locale = useLocale();
  const [query, search] = useState('');
  const available = (key: Choice, ids: string[]) => {
    const rows = new Map(options[key]);
    for (const id of ids) if (!rows.has(id)) rows.set(id, t(locale, 'app.material.unavailable'));
    return [...rows];
  };
  const visible = available(field, draft[field]).filter(
    ([id, label]) =>
      draft[field].includes(id) ||
      field === 'languages' ||
      label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  return (
    <div className="batch-options">
      {field === 'languages' && <small>{t(locale, 'app.batch.languageNote')}</small>}
      {field !== 'languages' && options[field].size > 8 && (
        <input
          className="input"
          aria-label={t(locale, 'app.batch.filter')}
          placeholder={t(locale, 'app.batch.filter')}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      )}
      {visible.length === 0 && <small>{t(locale, 'app.batch.none')}</small>}
      {visible.map(([id, label]) => (
        <div key={id}>
          <label className="panel-checkbox metadata-range">
            <input
              type="checkbox"
              checked={draft[field].includes(id)}
              onChange={() => change({ ...draft, [field]: toggle(draft[field], id) })}
            />
            {label}
          </label>
          {field === 'people' && draft.people.includes(id) && (
            <div role="group" aria-label={label} className="batch-roles">
              {available('roles', draft.roles.get(id) ?? []).map(([role, name]) => (
                <label className="panel-checkbox metadata-range" key={role}>
                  <input
                    type="checkbox"
                    checked={draft.roles.get(id)?.includes(role) ?? false}
                    onChange={() =>
                      change({
                        ...draft,
                        roles: new Map(draft.roles).set(
                          id,
                          toggle(draft.roles.get(id) ?? [], role),
                        ),
                      })
                    }
                  />
                  {name}
                </label>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
function actions(key: Field): Action[] {
  if (key === 'languages') return ['keep', 'add'];
  if (key === 'people' || key === 'genres' || key === 'keywords') return ['keep', 'add', 'replace'];
  return ['keep', 'set', 'clear'];
}
export function FieldworkBatchFields(
  props: Props & { preview?: Preview | undefined; targetName?: string | undefined },
) {
  const { draft, data, change, options } = props;
  const locale = useLocale();
  const [blurred, touch] = useState<Partial<Record<Field | 'reversed', boolean>>>({});
  const { preview, targetName } = props;
  const invalid =
    preview?.issue &&
    preview.field &&
    (blurred[preview.field] || (preview.issue === 'reversed' && blurred.reversed))
      ? preview.field
      : undefined;
  const text = (key: 'latitude' | 'longitude' | 'locationText' | 'startDate' | 'endDate') => {
    const field = key === 'latitude' || key === 'longitude' ? 'coordinates' : key;
    const label =
      key === 'latitude' || key === 'longitude'
        ? t(locale, `app.metadata.${key}`)
        : fieldTitle(locale, key);
    const props = {
      className: 'input',
      name: key,
      'aria-invalid': invalid === field,
      'aria-describedby': invalid === field ? 'batch-input-error' : undefined,
      'aria-label': label,
      value: draft[key],
    };
    function update(value: string) {
      if (
        field === 'startDate' ||
        field === 'endDate' ||
        invalid !== field ||
        (field === 'coordinates' && !draft.latitude && !draft.longitude) ||
        (field !== 'coordinates' && !draft[key])
      )
        touch((old) => ({
          ...old,
          [field]: false,
          ...(field === 'startDate' || field === 'endDate' ? { reversed: false } : {}),
        }));
      change({ ...draft, [key]: value });
    }
    if (key === 'startDate' || key === 'endDate')
      return (
        <DateInput
          {...props}
          label={label}
          onChange={update}
          onCalendarSelect={() => touch((old) => ({ ...old, reversed: true }))}
          onValidate={() =>
            touch((old) => ({
              ...old,
              [key]: true,
              ...(preview?.issue === 'reversed' && preview.field ? { [preview.field]: true } : {}),
            }))
          }
        />
      );
    return <input {...props} onChange={(e) => update(e.target.value)} />;
  };
  return (
    <>
      {fields.slice(0, data.kind === 'asset' ? fields.length : 3).map((key) => {
        const action = draft.actions[key] ?? 'keep';
        const current = data.targets.map((row) => fieldKey(row, key));
        const value =
          new Set(current).size > 1
            ? t(locale, 'app.batch.mixed')
            : present(data.targets[0]!, key, options, t(locale, 'app.workspace.languageUnknown')) ||
              t(locale, 'app.batch.empty');
        return (
          <div key={key} className="batch-field">
            <div className="batch-line">
              <label className="dialog-field-label" htmlFor={'batch-' + key}>
                {fieldTitle(locale, key)}
              </label>
              <small title={value}>{value}</small>
              <select
                className="input select-caret"
                id={'batch-' + key}
                name={key}
                value={action}
                onChange={(e) => {
                  touch((old) => ({ ...old, [key]: false }));
                  change({
                    ...draft,
                    actions: { ...draft.actions, [key]: e.target.value as Action },
                  });
                }}
              >
                {actions(key).map((op) => (
                  <option key={op} value={op}>
                    {t(locale, `app.batch.${op}`)}
                  </option>
                ))}
              </select>
            </div>
            {action !== 'keep' &&
              action !== 'clear' &&
              (key === 'coordinates' ? (
                <div
                  className="batch-coordinates"
                  onBlur={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget))
                      touch((old) => ({ ...old, coordinates: true }));
                  }}
                >
                  <label className="dialog-field-label">
                    {t(locale, 'app.metadata.latitude')}
                    {text('latitude')}
                  </label>
                  <label className="dialog-field-label">
                    {t(locale, 'app.metadata.longitude')}
                    {text('longitude')}
                  </label>
                </div>
              ) : key === 'locationText' ? (
                text(key)
              ) : key === 'startDate' || key === 'endDate' ? (
                <>
                  {text(key)}
                  <small>{t(locale, 'app.batch.dateHint')}</small>
                </>
              ) : (
                <Choices {...props} field={key} />
              ))}
            {key === invalid && preview?.issue && (
              <p id="batch-input-error" className="dialog-field-error" role="alert">
                {targetName}{' '}
                {t(
                  locale,
                  preview.issue === 'invalidPair'
                    ? 'app.batch.coordinatePair'
                    : `app.metadata.${preview.issue}`,
                )}
              </p>
            )}
          </div>
        );
      })}
    </>
  );
}
