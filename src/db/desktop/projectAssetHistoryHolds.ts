import type { SessionEdit } from './sessionEdit';
import { assetFileOf } from './projectAssets';
import type { AssetFile } from './projectAssetReferences';
import { readHistory, readCommittedHistory } from './sessionHistory';

export function batchFiles(edit: Extract<SessionEdit, { kind: 'fieldworkBatch' }>) {
  return edit.undo.targets.flatMap(({ before, after }) => [
    ...before.assetFiles,
    ...after.assetFiles,
  ]);
}

// The registration will be the next redo in this project. Aliases already
// undone on that same stack can only follow it. Never ignore live rows, other
// sessions, leases, or holds checked by purge.
function orderedAliases(sessionId: string, assetId: string, mediaId: string) {
  const books = readHistory().books.get(sessionId);
  if (!books) return;
  for (const [scope, book] of books) {
    if (!scope.startsWith('project/')) continue;
    const owner = book.undo.at(-1)?.edit;
    const registration =
      owner?.kind === 'projectAsset'
        ? owner.undo
        : owner?.kind === 'participant'
          ? owner.undo.imports.find((item) => item.change.id === assetId)?.change
          : undefined;
    if (registration?.id !== assetId || registration.registration?.media.id !== mediaId) continue;
    const aliases = new Set([assetId]);
    const followers = new Set<string>();
    for (const frame of [...book.redo].reverse()) {
      const edit = frame.edit;
      if (edit.kind === 'fieldworkBatch') {
        const uses = batchFiles(edit).filter(
          ({ file }) => file.kind === 'media' && file.id === mediaId,
        );
        if (uses.length > 0 && uses.every(({ assetId }) => aliases.has(assetId)))
          followers.add(frame.frameId);
        continue;
      }
      if (edit.kind === 'participant') {
        const uses = edit.undo.proofFiles.filter(
          (file) => file.kind === 'media' && file.id === mediaId,
        );
        if (uses.length > 0 && uses.every((file) => aliases.has(file.assetId)))
          followers.add(frame.frameId);
        continue;
      }
      if (edit.kind !== 'projectAsset') continue;
      const alias = edit.undo;
      if (alias.registration || alias.after?.asset.media_id !== mediaId) continue;
      if (alias.before?.asset.media_id !== mediaId) aliases.add(alias.id);
      if (aliases.has(alias.id)) followers.add(frame.frameId);
    }
    return followers;
  }
  return undefined;
}

export function historyHoldsAsset(
  file: AssetFile,
  excludingAssetId: string | undefined,
  activeSessionId: string | undefined,
  mode?: 'undo-registration',
) {
  const followers =
    mode === 'undo-registration' &&
    file.kind === 'media' &&
    activeSessionId !== undefined &&
    excludingAssetId !== undefined
      ? orderedAliases(activeSessionId, excludingAssetId, file.id)
      : undefined;
  for (const [sessionId, books] of readCommittedHistory().books)
    for (const book of books.values())
      for (const frame of [...book.undo, ...book.redo]) {
        if (sessionId === activeSessionId && followers?.has(frame.frameId) === true) continue;
        if (
          frame.edit.kind === 'fieldworkBatch' &&
          batchFiles(frame.edit).some(
            ({ file: held }) => held.kind === file.kind && held.id === file.id,
          )
        )
          return true;
        if (
          frame.edit.kind === 'participant' &&
          frame.edit.undo.proofFiles.some((p) => {
            // The owning joint step is removing this registration itself.
            if (
              p.assetId === excludingAssetId &&
              frame.edit.kind === 'participant' &&
              frame.edit.undo.imports.some((item) => item.change.id === p.assetId)
            )
              return false;
            if (p.kind !== file.kind || p.id !== file.id) return false;
            // Only a proof already undone in this session can follow its
            // own registration onto the redo stack. Purge still checks the ID.
            if (
              p.kind !== 'media' ||
              p.assetId !== excludingAssetId ||
              activeSessionId == null ||
              activeSessionId === ''
            )
              return true;
            const scope = frame.scopeIds[0];
            return (
              scope == null ||
              readHistory()
                .books.get(activeSessionId)
                ?.get(scope)
                ?.redo.some((other) => other.frameId === frame.frameId) !== true
            );
          })
        )
          return true;
        if (file.kind === 'media') {
          if (
            (frame.edit.kind === 'mediaLifecycle' || frame.edit.kind === 'manuscriptLifecycle') &&
            frame.edit.undo.before.media?.id === file.id
          )
            return true;
          if (frame.edit.kind === 'detachMedia' && frame.edit.undo.mediaId === file.id) return true;
          if (
            frame.edit.kind === 'attachMedia' &&
            [frame.edit.undo.beforeMediaId, frame.edit.undo.afterMediaId].includes(file.id)
          )
            return true;
        }
        const assets =
          frame.edit.kind === 'liftImport'
            ? frame.edit.undo.assets.map((a) => a.after)
            : frame.edit.kind === 'projectAsset'
              ? frame.edit.undo.id === excludingAssetId
                ? []
                : [frame.edit.undo.before, frame.edit.undo.after]
              : [];
        for (const value of assets) {
          if (!value) continue;
          const held = assetFileOf(value.asset);
          if (held.kind === file.kind && held.id === file.id) return true;
        }
      }
  return false;
}
