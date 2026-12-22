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
  const name = useRef<HTMLInputElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    name.current?.focus();
    name.current?.select();
  }, []);
  const label = (n: Record<string, string> | undefined) => labelOf(n, locale);
  const matches = selected(options, input);
  const source = options.source;
  return (
    <>
      <div className="conversion-note">
        {l('input', { name: label(options.inputName) })}
        {label(options.inputName) !== label(options.hostName) &&
          ' · ' + l('shared', { name: label(options.hostName) })}
      </div>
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
      <FormField
        label={l('name')}
        htmlFor={id}
        error={error ? <span id={id + '-error'}>{error}</span> : undefined}
      >
        <input
          ref={name}
          id={id}
          required
          aria-invalid={!!error}
          aria-describedby={error ? id + '-error' : undefined}
          value={input.name}
          onChange={(e) => change({ ...input, name: e.currentTarget.value })}
        />
      </FormField>
      {matches
        .filter((d) => d.existingNames.length)
        .map((d) => (
          <div key={d.languageId} className="conversion-note">
            {l('existing', {
              names: d.existingNames.join(' / '),
              target: label(d.targetName),
              host: label(options.hostName),
            })}
          </div>
        ))}
      <strong>{l('languages')}</strong>
      {options.members.map(({ languageId, languageName }) => {
        const list = options.directions.filter((d) => d.languageId === languageId);
        const active = matches.find((d) => d.languageId === languageId);
        const target = (targetId?: string) =>
          change({
            ...input,
            targets: [
              ...input.targets.filter((r) => r.languageId !== languageId),
              ...(targetId ? [{ languageId, targetId }] : []),
            ],
          });
        return (
          <section className="conversion-language" key={languageId}>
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
              <span className="conversion-note">
                {active ? l('sourceScheme', { name: label(active.sourceName) }) : l('keep')}
              </span>
            </div>
            {active && (
              <>
                <div className="conversion-pair">
                  <FormField label={l('target')}>
                    <select value={active.targetId} onChange={(e) => target(e.target.value)}>
                      {list.map((d) => (
                        <option key={d.targetId} value={d.targetId}>
                          {label(d.targetName)}
                        </option>
                      ))}
                    </select>
                  </FormField>
                  <div>
                    {l('rule')}
                    <div>
                      {label(active.sourceName)} → {label(active.targetName)}
                    </div>
                  </div>
                </div>
                <div className="conversion-note">{l('enabled')}</div>
              </>
            )}
          </section>
        );
      })}
      <div className="conversion-note">{l(options.directions.length ? 'mixed' : 'direction')}</div>
    </>
  );
}
