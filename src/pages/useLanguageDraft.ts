import { useLanguageRemoval } from './useLanguageRemoval';
import { useLayoutEffect, useState } from 'react';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import type { LanguageVarietyKind, ProfileChange } from '../app/desktopProjectReadPageAccess';
import { bindingChanges } from './languageDirectoryOptions';

export type Draft = {
  id: string;
  parentId: string;
  ready?: boolean;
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

export function useLanguageDraft(context: DirectoryContext, research: boolean) {
  const { model, language, client, sessionId, run } = context;
  const [lists, setLists] = useState(model.lists);
  const [profileDirty, setProfileDirty] = useState(false);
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
    const snapshot = model.snapshot;
    if (removal.disabled || !snapshot || !dirty || language.revision === undefined) return;
    const members = (role: 'object' | 'working') => {
      const rows = visible(role).map((row) => ({
        languageId: row.language.draftId,
        orthographyId: row.orthographyId,
      }));
      const assigned = new Set(rows.map((row) => row.languageId));
      for (const draft of drafts) {
        if (assigned.has(draft.parentId)) {
          assigned.add(draft.id);
          rows.push({ languageId: draft.id, orthographyId: null });
        }
      }
      return rows;
    };
    const objectLanguages = members('object'),
      workingLanguages = members('working');
    if (!objectLanguages.length || !workingLanguages.length) {
      validate((value) => value + 1);
      return;
    }
    const patch = {
      objectLanguages,
      workingLanguages,
      ...(profileDirty
        ? { languageProfile: { id: language.id, expectedRevision: language.revision, change } }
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
        definition: { name: { und: draft.name.trim() }, sourceType: 'user-custom' },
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
    dirty,
    setProfileDirty,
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
      return dialect ? title(dialect) + ' / ' + title(n) : title(n);
    })
    .join(' · ');
}
