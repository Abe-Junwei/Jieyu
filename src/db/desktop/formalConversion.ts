import type Database from 'better-sqlite3';
import { previewConversion } from './conversion';
import { InvalidReadScope } from './formalRead';
import { publicIdentifier, publicLabel } from './formalText';
import { desktopOperations } from './operationContract';

function readInput(args: Record<string, string>) {
  const { manuscriptId, layerId, name, targets, fieldValues, ...extra } = args;
  if (
    manuscriptId === undefined ||
    layerId === undefined ||
    name === undefined ||
    name.trim() === '' ||
    targets === undefined ||
    Object.keys(extra).length > 0 ||
    !publicLabel.test(name)
  )
    throw new InvalidReadScope();
  try {
    const {
      page: _page,
      locateBlocked: _locate,
      ...input
    } = desktopOperations['layers.previewConversion'].check({
      manuscriptId,
      inputLayerId: layerId,
      name,
      targets: JSON.parse(targets),
      fieldValues: JSON.parse(fieldValues ?? '{}'),
      page: 0,
    });
    if (input.targets.length === 0) throw new InvalidReadScope();
    return input;
  } catch {
    throw new InvalidReadScope();
  }
}

export function formalConversion(db: InstanceType<typeof Database>, args: Record<string, string>) {
  const input = readInput(args);
  const preview = previewConversion(db, input, 'all');
  const {
    hostLayerId,
    directions,
    compatibility,
    hits,
    unmatched,
    blocked,
    firstBlocked,
    invalidFields,
    rows,
  } = preview;
  // Never return a partial diff or derived counts for undisclosable text.
  if (
    hostLayerId === '' ||
    blocked === 'direction' ||
    rows.some(
      (row) =>
        !publicIdentifier.test(row.unitId) ||
        !publicLabel.test(row.before) ||
        !publicLabel.test(row.after),
    )
  )
    throw new InvalidReadScope();
  return {
    rows,
    counts: {
      conversion: {
        hostLayerId,
        directions,
        compatibility,
        hits,
        unmatched,
        blocked,
        firstBlocked,
        invalidFields,
      },
    },
  };
}
