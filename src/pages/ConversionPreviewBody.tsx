import { Fragment, useLayoutEffect, useRef } from 'react';
import { useLocale } from '../i18n';
import { DesktopCustomFields } from '../components/desktop/DesktopCustomFields';
import { FormDisclosure } from '../components/ui/FormDisclosure';
import { PanelButton } from '../components/ui/PanelButton';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type {
  ConversionInput,
  ConversionPreview,
  ConversionOptions,
  ConversionRow,
} from '../types/orthographyConversion';
import { labelOf } from './desktopOrthographyLabels';
import { labels, selected } from './conversionLabels';

function Original({ row }: { row: ConversionRow }) {
  let offset = 0;
  return (
    <>
      {row.unmatched.map(({ start, end }) => {
        const prior = offset;
        offset = end;
        return (
          <Fragment key={start}>
            {row.before.slice(prior, start)}
            <mark>{row.before.slice(start, end)}</mark>
          </Fragment>
        );
      })}
      {row.before.slice(offset)}
    </>
  );
}

function stamp(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return (
    Math.floor(seconds / 60)
      .toString()
      .padStart(2, '0') +
    ':' +
    (seconds % 60).toString().padStart(2, '0') +
    '.' +
    Math.floor((ms % 1000) / 100)
  );
}

export function ConversionPreviewBody({
  options,
  input,
  result,
  page,
  turn,
  change,
  edit,
  sessionId,
  call,
  errors,
  missing,
  dirty,
  stale,
  busy,
}: {
  options: ConversionOptions;
  input: ConversionInput;
  result: ConversionPreview;
  page: number;
  turn: (next: number) => void;
  change: (values: Record<string, unknown>) => void;
  edit: () => void;
  sessionId: string;
  call: NonNullable<DesktopReadHost['desktopCall']>;
  errors: string[];
  missing: number;
  dirty: boolean;
  stale: boolean;
  busy: boolean;
}) {
  const locale = useLocale(),
    l = labels(locale);
  const host = labelOf(options.hostName, locale),
    pages = Math.ceil(result.total / 20);
  const fields = useRef<HTMLDivElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const choices = selected(options, input);
  const reason = result.blocked
    ? l(result.blocked === 'name' ? 'nameConflict' : result.blocked, { name: input.name })
    : '';
  const blockedRow = useRef<HTMLTableRowElement>(null);
  useLayoutEffect(() => {
    if (table.current) table.current.closest('.dialog-body')?.scrollTo?.(0, 0);
    blockedRow.current?.scrollIntoView?.({ block: 'nearest' });
  }, [page, result]);
  useLayoutEffect(() => {
    if (busy) return;
    const first = fields.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (!first) return;
    const details = first.closest('details');
    if (details) details.open = true;
    first.focus();
    (first.closest('.dialog-field') ?? first).scrollIntoView?.({ block: 'nearest' });
  }, [result, busy]);
  return (
    <>
      <div className="conversion-row">
        <strong>
          {labelOf(options.inputName, locale)} → {input.name}
        </strong>
        <PanelButton variant="subtle" onClick={edit}>
          {l('edit')}
        </PanelButton>
      </div>
      <div className="conversion-note">
        {choices
          .map((d) => labelOf(d.sourceName, locale) + ' → ' + labelOf(d.targetName, locale))
          .join('　·　')}
        {choices.length < options.members.length && '　·　' + l('unselected')}
      </div>
      {stale ? (
        <div role="alert" className="conversion-warning">
          {l('staleText')}
        </div>
      ) : (
        <>
          {result.blocked && (
            <div className="conversion-warning" role="alert">
              {result.firstBlocked
                ? l('firstBlocked', { number: result.firstBlocked.index + 1, reason })
                : reason}
            </div>
          )}
          {result.compatibility && <div className="conversion-warning">{l('compat')}</div>}
          {result.blocked !== 'noChange' && result.rows.length > 0 && (
            <>
              <table ref={table}>
                <thead>
                  <tr>
                    <th>{l('unit')}</th>
                    <th>{l('before')}</th>
                    <th>{l('after')}</th>
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row, i) => (
                    <tr
                      key={row.unitId}
                      ref={result.firstBlocked?.unitId === row.unitId ? blockedRow : null}
                    >
                      <td>
                        <span className="conversion-stamp">
                          <span>{String(page * 20 + i + 1).padStart(2, '0')}</span>
                          <span>{row.startMs == null ? l('untimed') : stamp(row.startMs)}</span>
                        </span>
                      </td>
                      <td dir="auto">
                        <Original row={row} />
                      </td>
                      <td dir="auto">
                        {row.blocked ? (
                          <span className="conversion-warning">{l(row.blocked)}</span>
                        ) : (
                          row.after
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="conversion-note">{l('mixed')}</div>
              {result.unmatched > 0 && (
                <div className="conversion-note">{l('unmatched', { count: result.unmatched })}</div>
              )}
              {pages > 1 && (
                <div className="conversion-row">
                  <span className="conversion-note">{l('pages', { page: page + 1, pages })}</span>
                  <PanelButton
                    variant="subtle"
                    disabled={!page || dirty}
                    onClick={() => turn(page - 1)}
                  >
                    {l('prev')}
                  </PanelButton>
                  <PanelButton
                    variant="subtle"
                    disabled={page + 1 >= pages || dirty}
                    onClick={() => turn(page + 1)}
                  >
                    {l('next')}
                  </PanelButton>
                </div>
              )}
            </>
          )}
          {!result.blocked &&
            (result.definitions.length ? (
              <div ref={fields}>
                <FormDisclosure
                  initial
                  title={l('fields')}
                  caption={
                    missing
                      ? l('missing', { count: missing })
                      : l('filled', { count: result.definitions.length })
                  }
                >
                  <DesktopCustomFields
                    host={{ desktopCall: call }}
                    sessionId={sessionId}
                    values={input.fieldValues}
                    definitions={result.definitions}
                    onChange={change}
                    disabled={busy}
                    validationAttempt={0}
                    inlineErrors
                    disclosureErrors={errors}
                  />
                  <span className="conversion-note">
                    {l(missing ? 'once' : dirty ? 'changed' : 'checked', {
                      count: result.total,
                      host,
                    })}
                  </span>
                </FormDisclosure>
              </div>
            ) : (
              <span className="conversion-independent">{l('independent')}</span>
            ))}
        </>
      )}
    </>
  );
}
