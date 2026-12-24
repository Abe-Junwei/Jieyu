import { useState } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import {
  chooseCreationChild,
  creationDisplayDraft,
  removeCreationMember,
} from './desktopCreationDisplayDraft';
import type { CreationCatalogLanguage } from '../desktop/creationCatalogTypes';
import { dashboardTitle } from './desktopDashboardDisplay';
import type {
  CreationLanguageLists,
  CreationRole,
  CreationVarieties,
  CreationVariety,
} from './desktopProjectCreationDraft';
import {
  appendCreationVariety,
  applyCreationScheme,
  dropCreationVariety,
  registerCreationRole,
  replaceCreationRole,
} from './desktopLanguageRoleDraft';
import { useLocale } from '../i18n';

/** 新建项目对话框的语言草稿：角色、方言土语、正字法与展示名。 */
export function useDesktopCreationLanguages() {
  const locale = useLocale();
  const [{ lists, varieties }, setDraft] = useState<{
    lists: CreationLanguageLists;
    varieties: CreationVarieties;
  }>({ lists: { object: [], working: [] }, varieties: {} });
  const [displayValues, setDisplayValues] = useState(new Map<string, string>());
  const display = featureFlags.desktopLanguageDisplayEnabled
    ? creationDisplayDraft({ lists, varieties }, displayValues)
    : null;
  const [localLanguages, setLocalLanguages] = useState<CreationCatalogLanguage[]>([]);
  return {
    lists,
    varieties,
    localLanguages,
    display: display && {
      ...display,
      values: displayValues,
      change: (id: string, value: string) =>
        setDisplayValues((previous) => new Map(previous).set(id, value)),
      choose: (
        role: CreationRole,
        rootId: string,
        item: Omit<CreationVariety, 'draftId'>,
        reuse?: string,
      ) => {
        const draftId = reuse ?? crypto.randomUUID();
        setDraft((previous) => chooseCreationChild(previous, role, rootId, { ...item, draftId }));
        return draftId;
      },
      remove: (role: CreationRole, id: string) =>
        setDraft((previous) => removeCreationMember(previous, role, id)),
      scheme: (role: CreationRole, language: CreationCatalogLanguage, id: string | null) =>
        setDraft((previous) => ({
          ...previous,
          lists: applyCreationScheme(previous.lists, role, language.draftId, language, id),
        })),
    },
    setRole: (role: CreationRole, members: CreationLanguageLists[CreationRole]) =>
      setDraft((previous) => replaceCreationRole(previous, role, members)),
    addScheme: (
      role: CreationRole,
      language: CreationCatalogLanguage,
      input: Pick<
        CreationCatalogLanguage['orthographies'][number]['definition'],
        'name' | 'scriptTag' | 'fields'
      >,
    ) => {
      const draftId = crypto.randomUUID();
      const label = dashboardTitle(input.name, locale).normalize('NFC');
      const updated: CreationCatalogLanguage = {
        ...language,
        orthographies: [
          ...language.orthographies,
          {
            draftId,
            label,
            definition: {
              languageId: language.draftId,
              name: { und: label },
              scriptTag: input.scriptTag,
              ...(input.fields && Object.keys(input.fields).length ? { fields: input.fields } : {}),
              sourceType: 'user-custom',
            },
          },
        ],
      };
      if (!language.parentId)
        setLocalLanguages((previous) => [
          ...previous.filter((item) => item.draftId !== language.draftId),
          updated,
        ]);
      setDraft((previous) => ({
        ...previous,
        lists: applyCreationScheme(previous.lists, role, language.draftId, updated, draftId),
      }));
    },
    addVariety: (
      languageId: string,
      item: Omit<CreationVariety, 'draftId'>,
      role: CreationRole,
    ) => {
      const name = item.name.trim().normalize('NFC');
      if (!name) return;
      const draftId = crypto.randomUUID();
      setDraft((previous) =>
        appendCreationVariety(
          previous,
          localLanguages,
          languageId,
          { ...item, draftId, name },
          role,
        ),
      );
    },
    removeVariety: (languageId: string, draftId: string) =>
      setDraft((previous) => dropCreationVariety(previous, localLanguages, languageId, draftId)),
    register: (role: CreationRole, language: CreationCatalogLanguage) => {
      const known =
        [...lists.object, ...lists.working].find((row) => row.language.draftId === language.draftId)
          ?.language ??
        localLanguages.find((row) => row.draftId === language.draftId) ??
        language;
      setLocalLanguages((previous) =>
        previous.some((row) => row.draftId === known.draftId) ? previous : [...previous, known],
      );
      setDraft((previous) => registerCreationRole(previous, role, known));
    },
  };
}
