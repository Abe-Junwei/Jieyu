import { publicFileName } from './formalText';
import type Database from 'better-sqlite3';
import { InvalidReadScope } from './formalRead';
import { listActiveMedia } from './media';

export function formalMedia(
  db: InstanceType<typeof Database>,
  command: string,
  args: Record<string, string>,
) {
  if (command !== 'media.list' || Object.keys(args).length !== 0) throw new InvalidReadScope();
  // listActiveMedia returns the public asset label summary, blank for a protected
  // original (even across stores) or no active alias. Never fall back to a file path.
  return listActiveMedia(db)
    .filter(({ filename }) => publicFileName.test(filename))
    .map(({ id, filename, duration, createdAt }) => ({
      id,
      displayName: filename,
      duration,
      createdAt,
    }));
}
