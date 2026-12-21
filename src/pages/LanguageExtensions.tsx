import { useLayoutEffect, useRef } from 'react';
import type { useLanguageExtensions } from '../hooks/desktop/useLanguageExtensions';
import { DesktopCustomFields } from '../components/desktop/DesktopCustomFields';
import { FormDisclosure } from '../components/ui/FormDisclosure';
import { FormInlineRow } from '../components/ui/FormLayout';
import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, useLocale } from '../i18n';
import { DirectoryInput } from './DirectoryInput';
import type { DirectoryContext } from './projectDirectoryTypes';

type ExtensionDraft = ReturnType<typeof useLanguageExtensions>;

export function LanguageSearchAliases({ aliases, setAliases }: ExtensionDraft) {
  const locale = useLocale();
  const add = useRef<HTMLButtonElement>(null);
  const focus = (index: number) =>
    requestAnimationFrame(() => {
      const inputs = add.current?.parentElement?.querySelectorAll('input');
      (inputs?.item(index) ?? add.current)?.focus();
    });
  return (
    <FormDisclosure
      title={t(locale, 'app.directory.searchAliases')}
      caption={aliases.map((entry) => entry.alias).join(' · ')}
    >
      {aliases.map((entry, i) => {
        const title = tf(locale, 'app.directory.searchAlias', { index: i + 1 });
        return (
          <FormInlineRow
            key={entry.key}
            title={title}
            actions={
              <PanelButton
                variant="danger-subtle"
                size="sm"
                aria-label={tf(locale, 'app.directory.removeSearchAlias', { index: i + 1 })}
                onClick={() => {
                  setAliases(aliases.filter((row) => row.key !== entry.key));
                  focus(i);
                }}
              >
                {t(locale, 'app.directory.delete')}
              </PanelButton>
            }
          >
            <DirectoryInput
              aria-label={title}
              required
              pattern=".*\S.*"
              value={entry.alias}
              onChange={(event) => {
                const alias = event.target.value;
                setAliases(aliases.map((row) => (row.key === entry.key ? { ...row, alias } : row)));
              }}
            />
          </FormInlineRow>
        );
      })}
      <PanelButton
        ref={add}
        variant="subtle"
        icon="Plus"
        size="sm"
        onClick={() => {
          setAliases([...aliases, { key: crypto.randomUUID(), id: null, alias: '' }]);
          focus(aliases.length);
        }}
      >
        {t(locale, 'app.directory.addSearchAlias')}
      </PanelButton>
    </FormDisclosure>
  );
}

export function LanguageCustomFields({
  context,
  draft,
}: {
  context: DirectoryContext;
  draft: ExtensionDraft;
}) {
  const locale = useLocale();
  const body = useRef<HTMLDivElement>(null);
  const { languageDefinitions, validationAttempt } = context.model;
  useLayoutEffect(() => {
    if (!validationAttempt) return;
    const invalid = body.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    const details = invalid?.closest('details');
    if (details) details.open = true;
    invalid?.focus();
  }, [validationAttempt]);
  if (!languageDefinitions.length) return null;
  return (
    <FormDisclosure title={t(locale, 'app.metadata.custom')} initial>
      <div ref={body}>
        <DesktopCustomFields
          host={context.host}
          sessionId={context.sessionId}
          definitions={languageDefinitions}
          values={draft.values}
          onChange={(values) => {
            context.clearFailure();
            draft.setValues(values);
          }}
          disabled={context.saving}
          validationAttempt={validationAttempt}
          inlineErrors
        />
      </div>
    </FormDisclosure>
  );
}
