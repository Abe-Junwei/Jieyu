import { publicLabel } from './formalText';
import type Database from 'better-sqlite3';
import { checkManuscriptPreview } from './desktopInputChecks';
import { InvalidReadScope } from './formalRead';
import { previewManuscriptName } from './manuscriptNaming';
import { previewPresetFilename } from './namingPresetImport';
import { listNamingPresets } from './namingPresets';

type Db = InstanceType<typeof Database>;

function basename(value: string) {
  return value.trim() !== '' && !/^[.]{1,2}$|[\\/:*?"<>|\p{Cc}\p{Cs}]/u.test(value);
}

export function formalNaming(db: Db, command: string, args: Record<string, string>) {
  const keys = Object.keys(args);
  if (Object.values(args).some((value) => typeof value !== 'string' || /[\0\p{Cs}]/u.test(value)))
    throw new InvalidReadScope();
  if (command === 'naming.list' && keys.length === 0) {
    const presets = listNamingPresets(db);
    if (presets.some(({ name }) => !publicLabel.test(name))) throw new InvalidReadScope();
    return presets;
  }
  try {
    if (command === 'naming.previewManuscript') {
      const result = previewManuscriptName(db, checkManuscriptPreview({ assetId: null, ...args }));
      // Desktop suppresses the source name for protected originals and aliases.
      if (
        args.assetId !== undefined &&
        (result.sourceName === null || !basename(result.sourceName))
      )
        throw new InvalidReadScope();
      return [result];
    }
    const { presetId, filename, description = '' } = args;
    if (
      command !== 'naming.preview' ||
      keys.some((k) => !['presetId', 'filename', 'description'].includes(k)) ||
      presetId === undefined ||
      presetId.trim() === '' ||
      filename === undefined ||
      !basename(filename)
    )
      throw new InvalidReadScope();
    const { number, expectedRevision, displayName } = previewPresetFilename(db, filename, {
      presetId,
      description,
    });
    return [{ presetId, number, expectedRevision, displayName }];
  } catch {
    throw new InvalidReadScope();
  }
}
