import { useLayoutEffect, useRef } from 'react';
import type { useLanguageExtensions } from '../hooks/desktop/useLanguageExtensions';
import { DesktopCustomFields } from '../components/desktop/DesktopCustomFields';
import { FormDisclosure } from '../components/ui/FormDisclosure';
import { TokenField } from '../components/ui/TokenField';
import { t, useLocale } from '../i18n';
import type { DirectoryContext } from './projectDirectoryTypes';

type ExtensionDraft = ReturnType<typeof useLanguageExtensions>;

export function LanguageSearchAliases({ aliases, setAliases }: ExtensionDraft) {
  const locale = useLocale();
  const ids = new Map(aliases.map((row) => [row.key, row.id]));
  return (
    <TokenField
      label={t(locale, 'app.directory.searchAliases')}
      initial={aliases.map(({ key, alias }) => ({ key, text: alias }))}
      onValue={(rows) =>
        setAliases(rows.map(({ key, text }) => ({ key, alias: text, id: ids.get(key) ?? null })))
      }
    />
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
