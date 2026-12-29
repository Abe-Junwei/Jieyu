import { formalWorkspace } from './formalWorkspace';
import { formalConversion } from './formalConversion';
import { formalNaming } from './formalNaming';
import { formalOverview } from './formalOverview';
import { formalMaterial } from './formalMaterial';
import { formalRecordings } from './formalRecordings';
import { formalMedia } from './formalMedia';
import { formalNotes } from './formalNotes';
import { formalCatalog } from './formalCatalog';
import { formalLanguageUses } from './formalLanguageUses';
import { formalLayerLanguages } from './formalLayerLanguages';
import { formalPeople } from './formalPeople';
import { formalAssets } from './formalAssets';
import { formalFields } from './formalFields';
import { createHash } from 'node:crypto';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { formalRows, InvalidReadScope, type FormalScope } from './formalRead';
import { formalDetails } from './formalDetails';
import { formalSegments } from './formalSegments';
import { segmentQuery, desktopOperations, type ReadQuery } from './operationContract';
import { getProjectIdentity } from './projectIdentity';
import { InvalidLibrary, withReadOnlyProject } from './readOnlyProject';

export class StaleCursor extends Error {}
export class ReadDenied extends Error {}
export const pageLimit = 100;
type Scope = Omit<FormalScope, 'command'> & {
  command: ReadQuery['command'];
  unitId?: string | undefined;
  filters?: Record<string, string> | undefined;
};
type Request = Scope & { limit: number; cursor?: string | undefined };
type Authority = (projectId: string, scope: Readonly<Scope>) => string | null;

// A cursor is a consistency check, never an access grant. Recheck the active
// contract and the caller's authority even when the previous page was empty.
export function formalPage(path: string, input: Request, authority: Authority) {
  const { command, manuscriptId, layerId, unitId, limit, cursor } = input;
  const filters = input.filters && Object.freeze({ ...input.filters });
  const scope = Object.freeze({ command, manuscriptId, layerId, unitId, filters });
  const spec =
    command === segmentQuery.command
      ? { query: segmentQuery, undo: 'read' }
      : desktopOperations[command];
  if (spec?.query?.entry !== 'cli' || spec.query.command !== command || spec.undo !== 'read')
    throw new ReadDenied();
  const query = spec.query;
  if (
    'filtered' in query
      ? manuscriptId !== undefined || layerId !== undefined || unitId !== undefined
      : filters !== undefined
  )
    throw new InvalidReadScope();
  if ('detail' in query ? limit !== 1 || cursor !== undefined : unitId !== undefined)
    throw new InvalidReadScope();
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > pageLimit) throw new InvalidReadScope();
  return withReadOnlyProject(path, (db, folder) =>
    db.transaction(() => {
      const projectId = getProjectIdentity(db)?.id;
      if (projectId === undefined || projectId.trim() === '') throw new InvalidLibrary();
      const grant = authority(projectId, scope);
      if (typeof grant !== 'string' || grant === '') throw new ReadDenied();
      const file = statSync(join(folder, 'project.sqlite'), { bigint: true });
      const source = { projectId, command, manuscriptId, layerId, unitId, order: 'desktop' };
      const digest = createHash('sha256').update(
        JSON.stringify([
          1,
          folder,
          source,
          grant,
          limit,
          String(file.ino),
          String(file.mtimeNs),
          ...(filters ? [filters] : []),
        ]),
      );
      let rows;
      let counts:
        | ReturnType<typeof formalConversion>['counts']
        | ReturnType<typeof formalSegments>['counts']
        | undefined;
      try {
        if ('filtered' in query) {
          if (!filters) throw new InvalidReadScope();
          if (query.domain === 'workspace') ({ rows, counts } = formalSegments(db, filters));
          else if (command === 'layers.previewConversion')
            ({ rows, counts } = formalConversion(db, filters));
          else if (
            command === 'units.previewFrameEdges' ||
            command === 'manuscripts.readSourceAlignment' ||
            command === 'layers.listLaneLocks'
          )
            rows = formalWorkspace(db, command, filters);
          else if (query.domain === 'assets') rows = formalAssets(db, command, filters, folder);
          else if (query.domain === 'participants') rows = formalPeople(db, command, filters);
          else if (query.domain === 'customFields' || query.domain === 'fieldwork')
            rows = formalFields(db, command, filters);
          else if (query.domain === 'metadata') rows = formalLanguageUses(db, command, filters);
          else if (query.domain === 'layers' || query.domain === 'units')
            rows = formalLayerLanguages(db, command, filters);
          else if (query.domain === 'notes' || query.domain === 'points')
            rows = formalNotes(db, command, filters);
          else if (query.domain === 'recordings') rows = formalRecordings(db, command, filters);
          else if (query.domain === 'media') rows = formalMedia(db, command, filters);
          else if (query.domain === 'material') rows = formalMaterial(db, command, filters);
          else if (query.domain === 'naming') rows = formalNaming(db, command, filters);
          else if (query.domain === 'project') rows = formalOverview(db, command, filters, folder);
          else rows = formalCatalog(db, command, filters);
          if ('detail' in query && rows.length !== 1) throw new InvalidReadScope();
        } else
          rows =
            'detail' in query
              ? [formalDetails(db, { manuscriptId, layerId, unitId, command: query.command })]
              : formalRows(db, { command: query.command, manuscriptId, layerId });
      } catch (error) {
        if (cursor !== undefined && error instanceof InvalidReadScope) throw new StaleCursor();
        throw error;
      }
      if (counts) digest.update(JSON.stringify(counts));
      for (const row of rows) digest.update(JSON.stringify(row));
      const revision = digest.digest('hex');
      const token = (index: number) =>
        index +
        '.' +
        createHash('sha256')
          .update(revision + ':' + index)
          .digest('hex');
      const offset = cursor === undefined ? 0 : Number(cursor.split('.')[0]);
      if (
        cursor !== undefined &&
        (!Number.isSafeInteger(offset) ||
          offset <= 0 ||
          offset >= rows.length ||
          offset % limit !== 0 ||
          cursor !== token(offset))
      )
        throw new StaleCursor();
      const end = offset + limit;
      const truncated = end < rows.length;
      return {
        schemaVersion: 1,
        command,
        source,
        revision,
        total: rows.length,
        ...counts,
        totalExact: true,
        truncated,
        nextCursor: truncated ? token(end) : null,
        items: rows.slice(offset, end),
      };
    })(),
  );
}
