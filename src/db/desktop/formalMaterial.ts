import type Database from 'better-sqlite3';
import { InvalidReadScope } from './formalRead';
import { materialOptions } from './materialOptions';
import type { MaterialPerson } from './materialTypes';
import { readAssetSensitivity } from './projectAssetSensitivity';

function person({ personId, roles }: MaterialPerson) {
  return { personId, roles };
}

export function formalMaterial(
  db: InstanceType<typeof Database>,
  command: string,
  args: Record<string, string>,
) {
  const { kind, id } = args;
  if (
    command !== 'material.options' ||
    Object.keys(args).length !== 2 ||
    (kind !== 'asset' && kind !== 'manuscript') ||
    typeof id !== 'string' ||
    id.trim() === '' ||
    /[\0\uD800-\uDFFF]/u.test(id)
  )
    throw new InvalidReadScope();
  const sensitive = readAssetSensitivity(db);
  if (kind === 'asset' && sensitive.has(id)) throw new InvalidReadScope();
  let options;
  try {
    options = materialOptions(db, { kind, id });
  } catch {
    throw new InvalidReadScope();
  }
  const { revision, generation, terms, timeline, source, sourceError } = options;
  // Keep the manuscript readable without exposing protected originals or their people.
  const hidden = source !== null && sensitive.has(source.assetId);
  return [
    {
      kind,
      id,
      revision,
      generation,
      terms: terms.map(({ id, kind, label, revision, builtin }) => ({
        id,
        kind,
        label,
        revision,
        builtin,
      })),
      timeline: timeline.map(person),
      source:
        source && !hidden
          ? {
              assetId: source.assetId,
              revision: source.revision,
              generation: source.generation,
              people: source.people.map(person),
            }
          : null,
      ...(sourceError === true || hidden ? { sourceError: true } : {}),
    },
  ];
}
