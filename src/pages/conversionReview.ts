import type {
  ConversionInput,
  ConversionOptions,
  ConversionPreview,
} from '../types/orthographyConversion';
import type { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import { validDesktopField } from './desktopCustomFieldDraft';

type Direction = ConversionPreview['directions'][number];

function unchanged(input: ConversionInput, options: ConversionOptions, current: Direction[]) {
  return input.targets.filter(({ languageId, targetId }) => {
    const matches = (d: Direction) => d.languageId === languageId && d.targetId === targetId;
    const before = options.directions.filter(matches);
    const after = current.filter(matches);
    return (
      before.length === 1 &&
      after.length === 1 &&
      before[0]!.sourceId === after[0]!.sourceId &&
      before[0]!.bridgeId === after[0]!.bridgeId
    );
  });
}

export async function reviewConversion(
  client: ReturnType<typeof createDesktopClient>,
  sessionId: string,
  options: ConversionOptions,
  input: ConversionInput,
  page: number,
  paging: boolean,
) {
  const load = () => client.loadConversion(sessionId, { inputLayerId: input.inputLayerId });
  const fresh = await load();
  const targets = unchanged(input, options, fresh.directions);
  if (targets.length !== input.targets.length) return { fresh, targets };

  const preview = (draft: ConversionInput) =>
    client.previewConversion(sessionId, draft, page, !paging);
  let result = await preview(input);
  const fieldValues = Object.fromEntries(
    Object.entries(input.fieldValues).filter(([id]) =>
      result.definitions.some((def) => def.id === id),
    ),
  );
  const reviewed = { ...input, fieldValues };
  if (Object.keys(fieldValues).length !== Object.keys(input.fieldValues).length)
    result = await preview(reviewed);
  // Options and preview are separate reads. Check the identities actually used
  // by the calculation, including the second read after dropping obsolete fields.
  if (
    (result.blocked !== 'source' || result.directions.length > 0) &&
    unchanged(input, options, result.directions).length !== targets.length
  ) {
    const latest = await load();
    return { fresh: latest, targets: unchanged(input, options, latest.directions) };
  }
  return { fresh, reviewed, result };
}

export function fieldIssues(
  input: ConversionInput,
  view: { result: ConversionPreview; input: ConversionInput; rechecked: boolean } | null,
) {
  const errors: string[] = [];
  let missing = 0;
  if (view)
    for (const def of view.result.definitions) {
      const value = input.fieldValues[def.id];
      if (value === undefined) {
        missing++;
        if (view.rechecked) errors.push(def.id);
      } else if (
        !validDesktopField(def, value) ||
        (view.result.invalidFields.includes(def.id) && view.input.fieldValues[def.id] === value)
      )
        errors.push(def.id);
    }
  return { missing, errors };
}
