import { useMaterialDraft } from './useMaterialDraft';
import { useState } from 'react';
import type { CreationCatalogLanguage } from '../desktop/creationCatalogTypes';
import type {
  MetadataSnapshot,
  CustomFieldDefinition,
  createDesktopClient,
} from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { CreationLanguageLists } from './desktopProjectCreationDraft';
import { dashboardTitle } from './desktopDashboardDisplay';
import { type Locale, useLocale } from '../i18n';
import { metadataLists, readDirectory, type DirectoryData } from './desktopMetadataDraft';
import { projectLanguagePaths } from './projectLanguagePaths';

export function useMetadataFormDraft(
  host: DesktopReadHost,
  sessionId: string,
  kind: MetadataSnapshot['kind'],
  client: ReturnType<typeof createDesktopClient>,
  read: () => Promise<MetadataSnapshot>,
  current: () => boolean,
  clearRequest: () => void,
) {
  const locale = useLocale();
  const { resetMaterial, ...relations } = useMaterialDraft();
  const [snapshot, setSnapshot] = useState<MetadataSnapshot | null>(null);
  const [allowedLanguages, setAllowedLanguages] = useState<CreationLanguageLists>({
    object: [],
    working: [],
  });
  const [catalog, setCatalog] = useState<CreationCatalogLanguage[]>([]);
  const [languageDefinitions, setLanguageDefinitions] = useState<CustomFieldDefinition[]>([]);
  const [definitions, setDefinitions] = useState<CustomFieldDefinition[]>([]);
  const [description, setDescription] = useState('');
  const [name, setName] = useState('');
  const [lists, setLists] = useState<CreationLanguageLists>({ object: [], working: [] });
  const [fieldValues, setFieldValues] = useState<Record<string, unknown>>({});
  const [location, setLocation] = useState('');
  const [conflict, setConflict] = useState<MetadataSnapshot | null>(null);
  const adopt = (next: MetadataSnapshot, entries: CreationCatalogLanguage[]) => {
    const selections = metadataLists(next, entries);
    setSnapshot(next);
    resetMaterial();
    setDescription(next.description ?? '');
    setName(dashboardTitle(next.title, locale));
    setLists(selections);
    setFieldValues(next.fieldValues);
    setConflict(null);
    clearRequest();
  };
  const [directory, setDirectory] = useState<DirectoryData>({ nodes: [], schemes: [] });
  const refresh = async (preserve?: { revision: number }) => {
    const [next, languages, fields, folder, project] = await Promise.all([
      read(),
      client.listLanguages(sessionId),
      client.listCustomFieldDefinitions(sessionId),
      kind === 'project' ? client.getProjectLocation(sessionId) : Promise.resolve(''),
      kind === 'manuscript'
        ? client.getProject(sessionId).then((project) => {
            if (!project) throw Error('missing project');
            return client.getProjectMetadata(sessionId, project.id);
          })
        : null,
    ]);
    const data = await readDirectory(client, sessionId, languages, next, host, locale);
    const { orthographies, entries } = data;
    if (!current()) return;
    if (project) setAllowedLanguages(metadataLists(project, entries));
    setCatalog(entries);
    setLocation(folder);
    setLanguageDefinitions(fields.filter((field) => field.targetType === 'language'));
    setDefinitions(fields.filter((field) => field.targetType === kind));
    setDirectory({
      nodes: languages,
      schemes: orthographies,
      displays: (project ?? next).languageDisplays,
    });
    if (preserve && snapshot) {
      if (next.revision !== preserve.revision) {
        setConflict(next);
        return;
      }
      const fields = mergeProjectFields(snapshot, next, { name, description, fieldValues }, locale);
      let overlaps = !fields;
      const merged = mergeDirectoryLists(snapshot, next, entries, lists, () => {
        overlaps = true;
      });
      if (overlaps || !fields) {
        setConflict(next);
        return;
      }
      clearRequest();
      setName(fields.name);
      setDescription(fields.description);
      setFieldValues(fields.fieldValues);
      setSnapshot(next);
      setLists(merged);
    } else adopt(next, entries);
  };
  // Revision checks may reject the write before the unique-code check. Re-read the
  // directory after a known failure, while keeping the unsubmitted language draft.
  const occupiedLanguage = async (codes: string[], excluding?: string) => {
    if (!codes.length || !current()) return;
    const nodes = await client.listLanguages(sessionId);
    const owner = nodes.find(
      (node) => node.id !== excluding && node.glottocode && codes.includes(node.glottocode),
    );
    if (!owner || !current()) return;
    const next = await read();
    if (!current()) return;
    await refresh({ revision: next.revision });
    return projectLanguagePaths(nodes, locale).get(owner.id)?.path;
  };
  // A single source swap bumps generation without editing the manuscript's own fields.
  // Never carry a draft across recovery, a second lifecycle step or a concurrent edit.
  const refreshSource = async () => {
    if (!snapshot || snapshot.kind !== 'manuscript') return;
    const next = await read();
    if (!current()) return;
    if (isSourceReplacement(snapshot, next)) {
      setSnapshot(next);
      return next;
    }
    if (
      next.revision !== snapshot.revision ||
      next.lifecycleGeneration !== snapshot.lifecycleGeneration
    ) {
      setConflict(next);
      return;
    }
    return snapshot;
  };
  return {
    allowedLanguages,
    refreshSource,
    snapshot,
    clearSnapshot: () => setSnapshot(null),
    ...relations,
    conflict,
    setConflict,
    name,
    setName,
    description,
    setDescription,
    lists,
    setLists,
    fieldValues,
    setFieldValues,
    catalog,
    definitions,
    languageDefinitions,
    location,
    directory,
    refresh,
    adopt,
    occupiedLanguage,
  };
}

export function mergeDirectoryLists(
  snapshot: MetadataSnapshot,
  next: MetadataSnapshot,
  entries: CreationCatalogLanguage[],
  lists: CreationLanguageLists,
  setConflict: (value: MetadataSnapshot) => void,
) {
  const saved = metadataLists(next, entries);
  const merged: CreationLanguageLists = { object: [], working: [] };
  for (const role of ['object', 'working'] as const) {
    const original = snapshot[role === 'object' ? 'objectLanguages' : 'workingLanguages'];
    const prior = new Map(original.map((row) => [row.languageId, row.orthographyId]));
    const latest = new Map(saved[role].map((row) => [row.language.draftId, row]));
    const local = new Map(lists[role].map((row) => [row.language.draftId, row]));
    // Absent membership and a present role with no default (null) are distinct edits.
    for (const id of new Set([...prior.keys(), ...local.keys(), ...latest.keys()])) {
      const before = prior.get(id),
        draft = local.get(id)?.orthographyId,
        fresh = latest.get(id)?.orthographyId;
      if (draft !== before && fresh !== before && draft !== fresh) {
        setConflict(next);
        return lists;
      }
    }
    // Keep the committed order. Only replay actual additions, removals and default changes.
    for (const [id, row] of latest) {
      const draft = local.get(id);
      if (!draft && prior.has(id)) continue;
      merged[role].push(
        draft && draft.orthographyId !== prior.get(id) ? { ...draft, language: row.language } : row,
      );
    }
    for (const [id, row] of local) {
      if (latest.has(id) || prior.has(id)) continue;
      const language = entries.find((entry) => entry.draftId === id);
      if (
        !language &&
        (row.language.persisted ||
          [...snapshot.objectLanguages, ...snapshot.workingLanguages].some(
            (member) => member.languageId === id,
          ))
      ) {
        setConflict(next);
        return lists;
      }
      merged[role].push(language ? { ...row, language } : row);
    }
  }
  return merged;
}

export function mergeProjectFields(
  before: MetadataSnapshot,
  latest: MetadataSnapshot,
  local: { name: string; description: string; fieldValues: Record<string, unknown> },
  locale: Locale,
) {
  let conflict = false;
  const merge = <T>(original: T, draft: T, fresh: T) => {
    if (JSON.stringify(original) === JSON.stringify(draft)) return fresh;
    if (
      JSON.stringify(original) !== JSON.stringify(fresh) &&
      JSON.stringify(draft) !== JSON.stringify(fresh)
    )
      conflict = true;
    return draft;
  };
  const name = merge(
    dashboardTitle(before.title, locale),
    local.name,
    dashboardTitle(latest.title, locale),
  );
  const description = merge(before.description ?? '', local.description, latest.description ?? '');
  const fieldValues: Record<string, unknown> = {};
  for (const id of new Set([
    ...Object.keys(before.fieldValues),
    ...Object.keys(local.fieldValues),
    ...Object.keys(latest.fieldValues),
  ])) {
    const value = merge(before.fieldValues[id], local.fieldValues[id], latest.fieldValues[id]);
    if (value !== undefined) fieldValues[id] = value;
  }
  return conflict ? null : { name, description, fieldValues };
}

export function isSourceReplacement(before: MetadataSnapshot, after: MetadataSnapshot) {
  const { source: previous, lifecycleGeneration: from, ...base } = before;
  const { source: current, lifecycleGeneration: to, ...next } = after;
  return (
    before.kind === 'manuscript' &&
    from !== null &&
    to === from + 1 &&
    previous?.assetId !== current?.assetId &&
    JSON.stringify(base) === JSON.stringify(next)
  );
}
