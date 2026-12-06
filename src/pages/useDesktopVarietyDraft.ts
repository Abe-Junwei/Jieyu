import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import {
  createDesktopClient,
  type MetadataKind,
  type MetadataSnapshot,
} from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { VarietyRename } from '../app/desktopProjectReadPageAccess';
import type { CreationLanguageLists } from './desktopProjectCreationDraft';
import type { existingCreationFields } from './desktopMetadataDraft';

export function useDesktopVarietyDraft({
  desktopCall,
  sessionId,
  kind,
  snapshot,
  dirty,
  lists,
  setLists,
  languageFields,
}: {
  desktopCall: DesktopReadHost['desktopCall'] | undefined;
  sessionId: string;
  kind: MetadataKind;
  snapshot: MetadataSnapshot | null;
  dirty: boolean;
  lists: CreationLanguageLists;
  setLists: Dispatch<SetStateAction<CreationLanguageLists>>;
  languageFields: ReturnType<typeof existingCreationFields>;
}) {
  const [renames, setRenames] = useState<VarietyRename[]>([]);
  const activeRenames = renames.filter(({ role, languageId, field, from, to }) => {
    const row = lists[role].find((item) => item.language.draftId === languageId);
    const current = row?.[field === 'dialect' ? 'dialects' : 'vernaculars'];
    return current?.includes(to) && !current.includes(from);
  });
  const checksVarieties =
    featureFlags.desktopLayerRecordsEnabled &&
    kind === 'project' &&
    snapshot !== null &&
    dirty &&
    lists.object.length > 0 &&
    lists.working.length > 0;
  const varietyInput = JSON.stringify(
    checksVarieties
      ? {
          objectLanguages: languageFields.objectLanguages,
          workingLanguages: languageFields.workingLanguages,
          renames: activeRenames,
        }
      : null,
  );
  type Impact = Awaited<
    ReturnType<ReturnType<typeof createDesktopClient>['getMetadataVarietyUses']>
  >;
  const [varietyResult, setVarietyResult] = useState<{ input: string; value: Impact } | null>(null);
  const [varietyVersion, setVarietyVersion] = useState(0);
  useEffect(() => {
    if (varietyInput === 'null' || !desktopCall) return;
    let alive = true;
    void createDesktopClient({ desktopCall: desktopCall })
      .getMetadataVarietyUses(
        sessionId,
        JSON.parse(varietyInput) as Parameters<
          ReturnType<typeof createDesktopClient>['getMetadataVarietyUses']
        >[1],
      )
      .then((value) => {
        if (alive) setVarietyResult({ input: varietyInput, value });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [desktopCall, sessionId, varietyInput, varietyVersion]);
  const varietyImpact = varietyResult?.input === varietyInput ? varietyResult.value : undefined;
  const varietyUses = varietyImpact?.uses ?? [];
  const varietyBlocked =
    varietyUses.some((row) => row.replacement === null) ||
    (checksVarieties && activeRenames.length > 0 && !varietyImpact);
  function renameVariety(
    role: VarietyRename['role'],
    languageId: string,
    list: 'dialects' | 'vernaculars',
    from: string,
    to: string,
  ) {
    const field: VarietyRename['field'] = list === 'dialects' ? 'dialect' : 'vernacular';
    const row = snapshot?.[`${role}Languages`].find((member) => member.languageId === languageId);
    const existing = renames.find(
      (rename) =>
        rename.role === role &&
        rename.languageId === languageId &&
        rename.field === field &&
        rename.to === from,
    );
    const start = existing?.from ?? from;
    setRenames((items) => [
      ...items.filter((item) => item !== existing),
      ...(row?.[list]?.includes(start) && start !== to
        ? [{ role, languageId, field, from: start, to }]
        : []),
    ]);
    setLists((previous) => ({
      ...previous,
      [role]: previous[role].map((member) =>
        member.language.draftId !== languageId
          ? member
          : {
              ...member,
              [list]: member[list]?.map((value) => (value === from ? to : value)),
            },
      ),
    }));
  }
  return {
    varietyUses,
    varietyBlocked,
    renameVariety,
    patch:
      activeRenames.length && varietyImpact
        ? {
            varietyRenames: activeRenames,
            varietyBasis: varietyImpact.basis,
          }
        : {},
    reset: () => setRenames([]),
    invalidate: () => {
      if (checksVarieties) {
        setVarietyResult(null);
        setVarietyVersion((value) => value + 1);
      }
    },
  };
}
