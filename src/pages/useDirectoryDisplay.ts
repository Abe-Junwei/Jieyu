import { useState } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import { languageDisplayFor, languageDisplayNames } from '../desktop/languageDisplay';
import { t, useLocale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';
import type { DirectoryContext } from './projectDirectoryTypes';

export function useDirectoryDisplay({ model, language }: DirectoryContext, registeredName: string) {
  const locale = useLocale();
  const [draft, setDraft] = useState<string>();
  if (!featureFlags.desktopLanguageDisplayEnabled) return;
  const languageId = language.id;
  const nodes = model.nodes.map((node) => ({
    id: node.id,
    parentId: node.parentId ?? null,
    label: node.id === languageId ? registeredName : dashboardTitle(node.name, locale),
  }));
  const displays = model.snapshot?.languageDisplays ?? [];
  // A single input never includes on-screen disambiguation, even for identical paths.
  const initial =
    languageDisplayNames(nodes, displays, [languageId], (name) => name).get(languageId) ??
    registeredName;
  const value = draft ?? initial;
  const trimmed = value.trim().normalize('NFC');
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const parts: string[] = [];
  for (let node = byId.get(languageId); node; node = byId.get(node.parentId ?? ''))
    parts.unshift(node.label);
  const change =
    draft === undefined || trimmed === initial.normalize('NFC')
      ? undefined
      : languageDisplayFor(languageId, trimmed, parts.length ? parts : [registeredName]);
  return {
    value,
    change,
    edit: (text: string) => setDraft(text === initial ? undefined : text),
    validate: (text: string) =>
      !/[^\s\p{Cc}\p{Cf}]/u.test(text)
        ? t(locale, 'app.directory.displayNameRequired')
        : /[\0\p{Cs}]/u.test(text)
          ? t(locale, 'app.metadata.fieldInvalid')
          : '',
  };
}
