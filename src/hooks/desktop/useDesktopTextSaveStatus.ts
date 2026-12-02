import { useState } from 'react';
import {
  normalizeSave,
  isSameTextDraft,
  type DesktopTextDraft,
  type TextSaveResult,
} from '../../desktop/desktopTextDraft';

/** Observe the existing write result; never infer a committed save from a local draft. */
export function useDesktopTextSaveStatus(
  save: (draft: DesktopTextDraft, operationId: string) => Promise<boolean | TextSaveResult>,
) {
  const [result, setResult] = useState<{ draft: DesktopTextDraft; outcome: TextSaveResult } | null>(
    null,
  );
  return {
    save: async (draft: DesktopTextDraft, operationId: string): Promise<TextSaveResult> => {
      let outcome: TextSaveResult;
      try {
        outcome = normalizeSave(await save(draft, operationId));
      } catch {
        // A rejected bridge call cannot prove whether the write committed.
        outcome = 'unknown';
      }
      setResult({ draft, outcome });
      return outcome;
    },
    outcome: (draft: DesktopTextDraft | null) =>
      isSameTextDraft(result?.draft ?? null, draft) ? result?.outcome : undefined,
  };
}
