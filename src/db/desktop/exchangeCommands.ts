import { confirmForeignSource } from './importOutcome';
import { captureImportObjects, type ImportRef } from './importResultIds';
import type { DesktopOperations } from './operationContract';
import type { requireDesktopSession } from './projectSession';
import { withEditReceipt } from './editReceipts';
import { importForeignFile, previewForeignFile } from './foreignImport';
import {
  assertExportTarget,
  exportDesktopJym,
  exportDesktopJyt,
  exportDesktopManuscriptJyt,
  saveDesktopPackage,
} from './projectExchange';
import {
  consumeExchangePath,
  previewExchangePath,
  releaseExchangePath,
} from '../../desktop/exchangePathGrant';
type ContractCtx = {
  db: ReturnType<typeof requireDesktopSession>['db'];
  folder: string;
  sessionId: string;
};
export const desktopExchangeHandlers = {
  'exchange.previewImport': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['exchange.previewImport']['check']>,
    ) =>
      previewForeignFile({
        db: ctx.db,
        grantId: input.grantId,
        file: previewExchangePath(ctx.sessionId, input.grantId, 'import'),
        ...(input.rolesGrantId === undefined
          ? {}
          : { roles: previewExchangePath(ctx.sessionId, input.rolesGrantId, 'import-roles') }),
      }),
  },
  'exchange.importFile': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['exchange.importFile']['check']>,
    ) => {
      const { importFingerprint, ...payload } = input;
      const refs: ImportRef[] = [];
      let source: ReturnType<typeof confirmForeignSource> | undefined;
      return withEditReceipt(
        ctx.db,
        {
          operationId: input.operationId,
          kind: 'annotationImport',
          payload,
          importDigest: () => {
            source = confirmForeignSource(ctx.db, ctx.sessionId, payload, importFingerprint);
            return source.digest;
          },
          importObjects: refs,
          manuscriptId: () => null,
        },
        () => {
          source ??= confirmForeignSource(ctx.db, ctx.sessionId, payload, importFingerprint);
          const file = consumeExchangePath(ctx.sessionId, input.grantId, 'import');
          const roles =
            input.rolesGrantId === undefined
              ? undefined
              : consumeExchangePath(ctx.sessionId, input.rolesGrantId, 'import-roles');
          if (input.participants && (input.operationId?.trim() ?? '') === '')
            throw Error('missing import operation id');
          return captureImportObjects(ctx.db, refs, () =>
            importForeignFile(
              {
                grantId: input.grantId,
                ...(input.participants ? { participants: input.participants } : {}),
                sessionId: ctx.sessionId,
                folder: ctx.folder,
                file,
                db: ctx.db,
                ...(input.configuration === undefined
                  ? {}
                  : { configuration: input.configuration }),
                ...(roles === undefined ? {} : { roles }),
              },
              source?.snapshot,
            ),
          );
        },
      );
    },
  },
  'exchange.exportJyt': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['exchange.exportJyt']['check']>,
    ) => {
      const file = consumeExchangePath(ctx.sessionId, input.grantId, 'export');
      assertExportTarget(ctx.folder, file, mediaRelpaths(ctx.db));
      return saveDesktopPackage(file, exportDesktopJyt(ctx.db));
    },
  },
  'exchange.exportJym': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['exchange.exportJym']['check']>,
    ) => {
      const file = consumeExchangePath(ctx.sessionId, input.grantId, 'export');
      assertExportTarget(ctx.folder, file, mediaRelpaths(ctx.db));
      return saveDesktopPackage(file, exportDesktopJym(ctx.db, ctx.folder));
    },
  },
  'exchange.exportManuscript': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['exchange.exportManuscript']['check']>,
    ) => {
      const file = consumeExchangePath(ctx.sessionId, input.grantId, 'export');
      assertExportTarget(ctx.folder, file, mediaRelpaths(ctx.db));
      return saveDesktopPackage(file, exportDesktopManuscriptJyt(ctx.db, [input.manuscriptId]));
    },
  },
  'exchange.releaseImport': {
    run: (ctx: ContractCtx, input: { grantId: string; rolesGrantId?: string }) => {
      releaseExchangePath(ctx.sessionId, input.grantId, 'import');
      if (input.rolesGrantId !== undefined)
        releaseExchangePath(ctx.sessionId, input.rolesGrantId, 'import-roles');
      return { released: true as const };
    },
  },
};
function mediaRelpaths(db: { prepare(sql: string): { all(): unknown[] } }): string[] {
  return (db.prepare('SELECT relpath FROM media').all() as { relpath: string }[]).map(
    (row) => row.relpath,
  );
}
