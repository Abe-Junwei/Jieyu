import { FormDisclosure } from '../components/ui/FormDisclosure';
import { Fragment, type ReactNode } from 'react';
import { t, tf, useLocale, type Locale } from '../i18n';
import { fieldTitle } from './FieldworkBatchFields';
import { present, type Preview, type Options, type Field } from './fieldworkBatchDraft';

type Change = Preview['changes'][number];
type Row = Change['before'];

function difference(change: Change, field: Field, options: Options, locale: Locale) {
  const { before, after } = change;
  const empty = t(locale, 'app.batch.empty');
  const title = fieldTitle(locale, field);
  const unknown = t(locale, 'app.workspace.languageUnknown');

  function values(
    label: ReactNode,
    a: string[],
    b: string[],
    name: (id: string) => string | undefined,
  ) {
    const old = new Set(a),
      next = new Set(b);
    if (old.size === next.size && a.every((id) => next.has(id))) return null;
    function cell(ids: string[], other: Set<string>, kind: 'added' | 'removedValue') {
      if (!ids.length) return empty;
      return ids.map((id) => (
        <div key={id}>
          {!other.has(id) && (
            <span className={kind === 'added' ? 'batch-added' : 'batch-removed'}>
              {t(locale, `app.batch.${kind}`)}{' '}
            </span>
          )}
          {name(id) ?? empty}
        </div>
      ));
    }
    return (
      <tr>
        <th scope="row">{label}</th>
        <td>{cell(a, next, 'removedValue')}</td>
        <td>{cell(b, old, 'added')}</td>
      </tr>
    );
  }
  switch (field) {
    case 'people': {
      const roster = (row: Row) => new Map(row.relations.people.map((p) => [p.personId, p.roles]));
      const old = roster(before),
        next = roster(after);
      return (
        <>
          {values(title, [...old.keys()], [...next.keys()], (id) => options.people.get(id))}
          {[...new Set([...old.keys(), ...next.keys()])].map((id) => (
            <Fragment key={id}>
              {values(
                <>
                  {t(locale, 'app.batch.role')}
                  <span className="batch-role-owner">{options.people.get(id)}</span>
                </>,
                old.get(id) ?? [],
                next.get(id) ?? [],
                (role) => options.roles.get(role),
              )}
            </Fragment>
          ))}
        </>
      );
    }
    case 'languages': {
      const ids = (row: Row) => row.languages?.map((l) => l.languageId) ?? [];
      return values(
        title,
        ids(before),
        ids(after),
        (id) => options.languagePaths.get(id)?.path ?? unknown,
      );
    }
    case 'genres':
    case 'keywords':
      return values(title, before.relations[field], after.relations[field], (id) =>
        options[field].get(id),
      );
    default:
      return (
        <tr>
          <th scope="row">{title}</th>
          <td>{present(before, field, options, unknown) || empty}</td>
          <td>{present(after, field, options, unknown) || empty}</td>
        </tr>
      );
  }
}

export function BatchSummary({
  preview,
  names,
  options,
}: {
  preview: Preview;
  names: Map<string, string>;
  options: Options;
}) {
  const locale = useLocale();
  const changed = preview.changes.length;
  if (preview.issue) return null;
  if (preview.error)
    return (
      <p role="alert">
        {names.get(preview.target ?? '')} {preview.field && fieldTitle(locale, preview.field)}{' '}
        {t(locale, `app.batch.${preview.error}`)}
      </p>
    );
  const count = tf(locale, 'app.batch.impact', { changed, same: names.size - changed });
  if (!changed) return <p role="status">{count}</p>;
  return (
    <>
      <div aria-live="polite">
        <FormDisclosure compact initial title={t(locale, 'app.batch.summary')} caption={count}>
          <p>{count}</p>
          {preview.changes.map((row) => (
            <table key={row.id} className="batch-diff">
              <caption>{names.get(row.id)}</caption>
              <thead>
                <tr>
                  <th scope="col">{t(locale, 'app.batch.field')}</th>
                  <th scope="col">{t(locale, 'app.batch.before')}</th>
                  <th scope="col">{t(locale, 'app.batch.after')}</th>
                </tr>
              </thead>
              <tbody>
                {row.fields.map((key) => (
                  <Fragment key={key}>{difference(row, key, options, locale)}</Fragment>
                ))}
              </tbody>
            </table>
          ))}
        </FormDisclosure>
      </div>
      {preview.changes.map((row) => (
        <Fragment key={row.id}>
          {row.removedPeople.length > 0 && (
            <p className="batch-removed">
              {names.get(row.id)} · {t(locale, 'app.batch.removed')} {row.removedPeople.join(' / ')}
            </p>
          )}
          {row.removedRoles.length > 0 && (
            <p className="batch-removed">
              {names.get(row.id)} · {t(locale, 'app.batch.removedRoles')}{' '}
              {row.removedRoles.join(' / ')}
            </p>
          )}
        </Fragment>
      ))}
    </>
  );
}
