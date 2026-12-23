import { useId, useLayoutEffect, useRef } from 'react';
import { FormField } from '../components/ui/FormField';
import { useLocale } from '../i18n';
import type { ConversionOptions, ConversionInput } from '../types/orthographyConversion';
import { labelOf } from './desktopOrthographyLabels';
import { labels, selected } from './conversionLabels';

export function ConversionSettings({
  options,
  input,
  change,
  error,
  layers,
}: {
  options: ConversionOptions;
  input: ConversionInput;
  change: (input: ConversionInput) => void;
  error: string;
  layers: readonly { id: string; name?: Record<string, string> }[];
}) {
  const locale = useLocale(),
    l = labels(locale);
  const first = useRef<HTMLSelectElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    first.current?.focus();
  }, []);
  const label = (n: Record<string, string> | undefined) => labelOf(n, locale);
  const matches = selected(options, input);
  const source = options.source;
  const multi = options.members.length > 1;
  const host = label(options.hostName);
  const origin = label(options.inputName);
  return (
    <>
      <div className="conversion-note">{l('input', { name: origin })}</div>
      {source && (
        <div className="conversion-note">
          {l('from', {
            input:
              label(
                options.sourceInputName ?? layers.find((x) => x.id === source.inputLayerId)?.name,
              ) || l('deleted'),
            time: new Date(source.generatedAt).toLocaleString(locale),
          })}
          {source.directions.map((d, i) => (
            <div key={d.languageId}>
              {label(options.sourceLabels?.[i]?.source) || l('deleted')} →{' '}
              {label(options.sourceLabels?.[i]?.target) || l('deleted')} · {l('rule')}{' '}
              {l('revision', { number: d.bridgeRevision })}
            </div>
          ))}
        </div>
      )}
      {!options.members.length && <div className="conversion-error">{l('direction')}</div>}
      {options.members.map(({ languageId, languageName, sourceName }) => {
        const list = options.directions.filter((d) => d.languageId === languageId);
        const active = matches.find((d) => d.languageId === languageId);
        const sourceLabel = label(active?.sourceName ?? sourceName);
        const target = (targetId?: string) => {
          const targets = input.targets.filter((row) => row.languageId !== languageId);
          if (targetId) {
            const index = input.targets.findIndex((row) => row.languageId === languageId);
            targets.splice(index < 0 ? targets.length : index, 0, { languageId, targetId });
          }
          change({ ...input, targets });
        };
        return (
          <section className="conversion-language" key={languageId}>
            {multi && (
              <div className="conversion-row">
                <label className="panel-checkbox">
                  <input
                    type="checkbox"
                    disabled={!list.length}
                    checked={!!active}
                    onChange={(e) =>
                      target(
                        e.target.checked
                          ? (list.find((d) => d.preferred) ?? list[0])?.targetId
                          : undefined,
                      )
                    }
                  />{' '}
                  {label(languageName)}
                </label>
                {!active && <span className="conversion-note">{l('keep')}</span>}
              </div>
            )}
            {(active || !multi) && (
              <div className="conversion-pair">
                <div className="conversion-source">
                  <span className="dialog-field-label">{l('sourceScheme')}</span>
                  <strong>{sourceLabel || l('unset')}</strong>
                </div>
                <span aria-hidden="true">→</span>
                {active ? (
                  <FormField label={l('target')}>
                    <select
                      ref={!multi ? first : undefined}
                      value={active.targetId}
                      onChange={(e) => target(e.target.value)}
                    >
                      {list.map((d) => (
                        <option key={d.targetId} value={d.targetId}>
                          {label(d.targetName)}
                        </option>
                      ))}
                    </select>
                  </FormField>
                ) : (
                  <div className="conversion-source">
                    <span className="dialog-field-label">{l('target')}</span>
                    <span className="conversion-note">{l('unavailable')}</span>
                  </div>
                )}
              </div>
            )}
            {!list.length && (
              <span className={multi ? 'conversion-note' : 'conversion-error'}>
                {sourceLabel ? l('activate', { name: sourceLabel }) : l('direction')}
              </span>
            )}
          </section>
        );
      })}
      {!!options.directions.length && (
        <FormField
          label={l('name')}
          htmlFor={id}
          hint={l('shared', { name: host })}
          error={error ? <span id={id + '-error'}>{error}</span> : undefined}
        >
          <input
            id={id}
            required
            aria-invalid={!!error}
            aria-describedby={error ? id + '-error' : undefined}
            value={input.name}
            onChange={(e) => change({ ...input, name: e.currentTarget.value })}
          />
        </FormField>
      )}
      {matches
        .filter((d) => d.existingNames.length && !error)
        .map((d) => (
          <div key={d.languageId} className="conversion-note">
            {l('existing', {
              names: d.existingNames.join(' / '),
              target: label(d.targetName),
              host,
            })}
          </div>
        ))}
    </>
  );
}
