import { useState } from 'react';
import type {
  CustomFieldDefinition,
  ProjectLanguage,
} from '../../app/desktopProjectReadPageAccess';

type AliasDraft = { id: string | null; key: string; alias: string };

export function useLanguageExtensions(
  language: ProjectLanguage,
  definitions: CustomFieldDefinition[],
) {
  const editable = language.aliases.filter(
    (item) => item.aliasType === 'search' && item.sourceType === 'user-custom',
  );
  const initial = language.profile?.fieldValues ?? {};
  // Close checks the form snapshot again after confirmation. Reference edits may not
  // change any native input, so expose a counter instead of serializing private values.
  const [version, bump] = useState(0);
  const [values, setValues] = useState(initial);
  const [aliases, setAliases] = useState<AliasDraft[]>(() =>
    editable.map(({ id, alias }) => ({ id, key: id, alias })),
  );
  const prior = new Map(editable.map((row) => [row.id, row.alias]));
  const changes: { id: string | null; alias: string | null }[] = [];
  for (const { id, alias } of aliases) {
    if (id === null || prior.get(id) !== alias) changes.push({ id, alias: alias.trim() });
    if (id !== null) prior.delete(id);
  }
  for (const id of prior.keys()) changes.push({ id, alias: null });
  const fieldChanges = definitions
    .filter(({ id }) => JSON.stringify(initial[id]) !== JSON.stringify(values[id]))
    .map(({ id, revision }) => ({
      definitionId: id,
      expectedRevision: revision,
      value: values[id] ?? null,
    }));
  return {
    version,
    aliases,
    setAliases(rows: AliasDraft[]) {
      setAliases(rows);
      bump((v) => v + 1);
    },
    values,
    setValues(next: Record<string, unknown>) {
      setValues(next);
      bump((v) => v + 1);
    },
    dirty: !!(changes.length || fieldChanges.length),
    patch: {
      ...(changes.length ? { searchAliasChanges: changes } : {}),
      ...(fieldChanges.length ? { fieldChanges } : {}),
    },
  };
}
