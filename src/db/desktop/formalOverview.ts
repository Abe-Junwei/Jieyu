import type Database from 'better-sqlite3';
import { InvalidReadScope, publicTitle } from './formalRead';
import { readProjectOverview } from './projectOverview';

export function formalOverview(
  db: InstanceType<typeof Database>,
  command: string,
  args: Record<string, string>,
  folder: string,
) {
  if (command !== 'project.overview' || Object.keys(args).length !== 0)
    throw new InvalidReadScope();
  // Recording aliases may be sensitive. Keep the aggregate and availability, never
  // the media identity, filename or desktop revision derived from those fields.
  const {
    project,
    manuscripts,
    progress,
    recordings,
    contentCounts,
    languageDirectory,
    attachmentCount,
  } = readProjectOverview(db, folder);
  publicTitle(project.title);
  for (const manuscript of manuscripts) publicTitle(manuscript.title);
  return [
    {
      project,
      progress,
      recordings,
      contentCounts,
      languageDirectory,
      attachmentCount,
      manuscripts: manuscripts.map(({ recording, ...row }) => ({
        ...row,
        recordingAvailability: recording?.availability ?? null,
      })),
    },
  ];
}
