import { useState } from 'react';
import type { CreationCatalogLanguage as Language } from '../../desktop/creationCatalogTypes';
import type { SelectedCreationLanguage } from '../../pages/desktopProjectCreationDraft';
import type { RequiredLanguageFields } from '../../components/desktop/DesktopCreationLanguageRegistration';
import { identityMatches, uniqueLanguages } from '../../components/desktop/LanguageIdentityChoice';

type Decision = { staged: Language[]; candidate: Language; remaining: Language[] };

/** Resolve only new references. An explicit project/draft ID never goes through code matching.
 * Delay changes to the parent form until all pending choices have been resolved. */
export function useCreationCandidates(
  local: Language[],
  selected: SelectedCreationLanguage[],
  fields: RequiredLanguageFields | undefined,
  onChange: (rows: SelectedCreationLanguage[]) => void,
) {
  const [decision, setDecision] = useState<Decision>();
  const catalog = (staged: Language[]) => uniqueLanguages([...local, ...staged]);
  const accept = (entries: Language[], staged: Language[] = []) => {
    const pending = [...staged];
    for (const [index, candidate] of entries.entries()) {
      const known = catalog(pending);
      if (
        !known.some((row) => row.draftId === candidate.draftId) &&
        (fields?.definitions.length ||
          identityMatches(
            known,
            candidate.label,
            candidate.iso6393 ?? '',
            candidate.definition.glottocode ?? '',
          ).matches.length)
      ) {
        setDecision({ staged: pending, candidate, remaining: entries.slice(index + 1) });
        return;
      }
      pending.push(candidate);
    }
    const ids = new Set(selected.map((row) => row.language.draftId));
    const added = uniqueLanguages(pending).filter((row) => !ids.has(row.draftId));
    if (added.length)
      onChange([...selected, ...added.map((language) => ({ language, orthographyId: null }))]);
    setDecision(undefined);
  };
  const prompt = decision && {
    catalog: catalog(decision.staged),
    candidate: decision.candidate,
    fields,
    onClose: () => setDecision(undefined),
    onSave: (row: Language) => accept(decision.remaining, [...decision.staged, row]),
  };
  return { accept, prompt };
}
