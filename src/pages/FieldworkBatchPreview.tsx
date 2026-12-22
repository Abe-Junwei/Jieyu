import { FormDisclosure } from '../components/ui/FormDisclosure';
import { t, tf, useLocale } from '../i18n';
import { fieldTitle } from './FieldworkBatchFields';
import { present, type Preview, type Options } from './fieldworkBatchDraft';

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
  const unknown = t(locale, 'app.workspace.languageUnknown');
  const empty = t(locale, 'app.batch.empty');
  return (
    <div aria-live="polite">
      <FormDisclosure initial title={t(locale, 'app.batch.summary')} caption={count}>
        <p>{count}</p>
        {preview.changes.map(({ id, fields, after }) => (
          <table key={id} className="batch-result">
            <caption>{names.get(id)}</caption>
            <tbody>
              {fields.map((field) => (
                <tr key={field}>
                  <th scope="row">{fieldTitle(locale, field)}</th>
                  <td>
                    {field === 'people' && after.relations.people.length
                      ? after.relations.people.map(({ personId, roles }) => (
                          <div key={personId}>
                            {options.people.get(personId) ?? empty}
                            {roles.length > 0 && (
                              <span>
                                {' '}
                                ·{' '}
                                {roles.map((role) => options.roles.get(role) ?? empty).join(' / ')}
                              </span>
                            )}
                          </div>
                        ))
                      : present(after, field, options, unknown) || empty}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </FormDisclosure>
    </div>
  );
}
