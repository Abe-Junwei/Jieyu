import { useState } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import { languageDisplayNames, type LanguageDisplay } from '../desktop/languageDisplay';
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
  const change: LanguageDisplay | undefined =
    draft === undefined || trimmed === initial.normalize('NFC')
      ? undefined
      : trimmed === registeredName.trim().normalize('NFC')
        ? { languageId, mode: 'root', customValue: null }
        : { languageId, mode: 'custom', customValue: trimmed };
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
