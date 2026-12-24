import { languagePathSeparator } from '../desktop/languagePaths';
import { mergeDirectoryLists } from './useMetadataFormDraft';
import { metadataLists } from './desktopMetadataDraft';
import { useLanguageExtensions } from '../hooks/desktop/useLanguageExtensions';
import { validDesktopFields } from './desktopCustomFieldDraft';
import { useLanguageRemoval } from './useLanguageRemoval';
import { useDirectoryDisplay } from './useDirectoryDisplay';
import { useLayoutEffect, useState } from 'react';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import type { LanguageVarietyKind, ProfileChange } from '../app/desktopProjectReadPageAccess';
import { bindingChanges } from './languageDirectoryOptions';
import {
  moveRolesOntoNewChildren,
  parentMapFromNodes,
  rollbackRoleAfterRemoval,
} from '../desktop/languageRoleNormalize';

export type Draft = {
  id: string;
  parentId: string;
  ready?: boolean;
  fieldValues?: Record<string, unknown>;
  kind: LanguageVarietyKind;
  name: string;
};
function varietyView({ model, language, rootId }: DirectoryContext) {
  const root = model.nodes.find((n) => n.id === rootId) ?? language;
  const children = model.nodes.filter((n) => n.parentId === root.id);
  const dialects = children.filter((n) => n.varietyKind === 'dialect');
  const parents = new Set([root.id, ...dialects.map((n) => n.id)]);
  const locals = model.nodes.filter(
    (n) => n.varietyKind === 'vernacular' && n.parentId && parents.has(n.parentId),
  );
  const visible = [...children.filter((n) => n.varietyKind !== 'vernacular'), ...locals];
  return { root, children, dialects, locals, visible };
}

export function useLanguageDraft(
  context: DirectoryContext,
  research: boolean,
  registeredName: string,
) {
  const { model, language, client, sessionId, run } = context;
  const display = useDirectoryDisplay(context, registeredName);
  // Saving the directory must not commit pending edits in the project form.
  const [baseline, setBaseline] = useState(model.snapshot);
  const [lists, setLists] = useState(() =>
    baseline ? metadataLists(baseline, model.catalog) : model.lists,
  );
  const { snapshot, catalog, setConflict } = model;
  // A late code collision can refresh the project while this detail stays open.
  // Never send old role lists with the newly observed project revision.
  useLayoutEffect(() => {
    if (!snapshot || !baseline || baseline === snapshot) return;
    let conflict = false;
    const next = mergeDirectoryLists(baseline, snapshot, catalog, lists, () => {
      conflict = true;
    });
    const setting = (data: typeof snapshot) =>
      data.languageDisplays?.find((row) => row.languageId === language.id);
    if (
      conflict ||
      (display?.change && JSON.stringify(setting(baseline)) !== JSON.stringify(setting(snapshot)))
    ) {
      setConflict(snapshot);
      return;
    }
    setBaseline(snapshot);
    setLists(next);
  }, [snapshot, baseline, catalog, lists, setConflict, display?.change, language.id]);
  const [basicDirty, setProfileDirty] = useState(false);
  const extensions = useLanguageExtensions(language, model.languageDefinitions);
  const profileDirty = basicDirty || extensions.dirty;
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const { previewVarieties } = context;
  useLayoutEffect(() => {
    if (!research) previewVarieties?.({ drafts, removed });
    return () => {
      if (!research) previewVarieties?.(undefined);
    };
  }, [drafts, removed, previewVarieties, research]);
  const removal = useLanguageRemoval(context, removed);
  const [validationAttempt, validate] = useState(0);
  const visible = (role: 'object' | 'working') =>
    lists[role].filter((row) => !removed.includes(row.language.draftId));
  const local = {
    ...model,
    lists: { object: visible('object'), working: visible('working') },
    setLists,
    validationAttempt,
  };
  const dirty =
    !!display?.change ||
    profileDirty ||
    bindingChanges(local, language.id).defaultsChanged ||
    !!drafts.length ||
    !!removed.length;
  const { setRecordOpen } = model;
  useLayoutEffect(() => {
    if (!research) setRecordOpen(dirty);
  }, [dirty, research, setRecordOpen]);
  const save = (change: Extract<ProfileChange, { action: 'profile' }>) => {
    if (research) return context.save(change);
    if (display?.change && display.validate(display.value)) return;
    if (baseline !== snapshot || model.conflict) return;
    if (removal.disabled || !snapshot || !dirty || language.revision === undefined) return;
    const members = (role: 'object' | 'working') => {
      const parentById = parentMapFromNodes([
        ...model.nodes,
        ...drafts.map((draft) => ({ id: draft.id, parentId: draft.parentId })),
      ]);
      const rows = rollbackRoleAfterRemoval(
        lists[role].map((row) => ({
          languageId: row.language.draftId,
          orthographyId: row.orthographyId,
        })),
        new Set(removed),
        parentById,
        (languageId) => ({ languageId, orthographyId: null }),
      );
      return moveRolesOntoNewChildren(
        rows,
        drafts.map((draft) => ({ draftId: draft.id, parentId: draft.parentId })),
        parentById,
        (child) => ({ languageId: child.draftId, orthographyId: null }),
      );
    };
    const objectLanguages = members('object'),
      workingLanguages = members('working');
    if (
      !objectLanguages.length ||
      !workingLanguages.length ||
      !validDesktopFields(model.languageDefinitions, extensions.values) ||
      drafts.some(
        (draft) => !validDesktopFields(model.languageDefinitions, draft.fieldValues ?? {}),
      )
    ) {
      validate((value) => value + 1);
      return;
    }
    const patch = {
      objectLanguages,
      workingLanguages,
      ...(display?.change ? { languageDisplays: [display.change] } : {}),
      ...(profileDirty
        ? {
            languageProfile: {
              id: language.id,
              expectedRevision: language.revision,
              change: { ...change, ...extensions.patch },
            },
          }
        : {}),
      ...(removed.length
        ? {
            removeLanguages: removed.map((id) => ({
              id,
              ...removal.confirmation(id),
              expectedRevision: model.nodes.find((node) => node.id === id)!.revision!,
            })),
          }
        : {}),
      newLanguages: drafts.map((draft) => ({
        draftId: draft.id,
        parentId: draft.parentId,
        varietyKind: draft.kind,
        definition: {
          name: { und: draft.name.trim() },
          sourceType: 'user-custom',
          ...(draft.fieldValues ? { fieldValues: draft.fieldValues } : {}),
        },
      })),
    };
    run(async (operationId) => {
      const result = await client.updateProjectMetadata(
        sessionId,
        { id: snapshot.id, expectedRevision: snapshot.revision, patch },
        operationId,
      );
      return { revision: result.revision, select: language.id };
    });
  };
  return {
    removal,
    local: { ...context, model: local },
    save,
    display,
    dirty,
    setProfileDirty,
    extensions,
    childrenDraft: {
      drafts,
      setDrafts,
      removed,
      setRemoved,
      view: varietyView(context),
    },
  };
}

type Node = DirectoryContext['model']['nodes'][number];
export function removedNames(
  visible: Node[],
  dialects: Node[],
  removed: string[],
  title: (n: Node) => string,
) {
  return visible
    .filter((n) => removed.includes(n.id))
    .map((n) => {
      const dialect = dialects.find((d) => d.id === n.parentId);
      return dialect ? title(dialect) + languagePathSeparator + title(n) : title(n);
    })
    .join(' · ');
}
