import { randomUUID } from 'node:crypto';
import { constants, copyFileSync, existsSync, unlinkSync, linkSync } from 'node:fs';
import type { ParticipantUndo } from './participantWrite';
import type { HistoryFrame } from './sessionHistory';
import {
  assetFileStamp,
  managedAssetPath,
  verifyPublishedCopy,
  syncStagedCopy,
} from './projectAssetFiles';
import { markProofCopy } from './participantProofJournal';

export type ProofCopy = { relpath: string; stamp: string };
type Register = (action: () => void) => void;

// Never remove the local source or a replacement of a managed copy.
export function discardCopy(folder: string, copy: ProofCopy) {
  const file = managedAssetPath(folder, copy.relpath);
  if (existsSync(file) && assetFileStamp(file) === copy.stamp) unlinkSync(file);
}

function privateCopy(folder: string, source: string, digest: string) {
  const relpath = 'attachments/tmp/' + randomUUID();
  const file = managedAssetPath(folder, relpath, true);
  copyFileSync(source, file, constants.COPYFILE_EXCL);
  try {
    syncStagedCopy(file);
    verifyPublishedCopy(file, digest);
    return { file, copy: { relpath, stamp: assetFileStamp(file) } };
  } catch (error) {
    unlinkSync(file);
    throw error;
  }
}

export function publishCopy(
  folder: string,
  source: string,
  relpath: string,
  digest: string,
  rollback: Register,
  commit: Register,
) {
  const file = managedAssetPath(folder, relpath, true);
  if (existsSync(file)) {
    verifyPublishedCopy(file, digest);
    return null;
  }
  let clear: () => void;
  const temp = privateCopy(folder, source, digest);
  try {
    clear = markProofCopy(folder, temp.file, relpath, digest);
    try {
      linkSync(temp.file, file);
    } catch (error) {
      clear();
      throw error;
    }
    commit(clear);
  } finally {
    unlinkSync(temp.file);
  }
  const copy = { relpath, stamp: assetFileStamp(file) };
  rollback(() => {
    discardCopy(folder, copy);
    clear();
  });
  verifyPublishedCopy(file, digest);
  return copy;
}

export function stageRedo(
  folder: string,
  owned: ProofCopy,
  digest: string,
  rollback: Register,
  commit: Register,
) {
  const source = managedAssetPath(folder, owned.relpath);
  if (assetFileStamp(source) !== owned.stamp) throw Error('participant proof file is stale');
  const { copy } = privateCopy(folder, source, digest);
  rollback(() => discardCopy(folder, copy));
  const clear = markProofCopy(folder, source, owned.relpath, digest);
  rollback(clear);
  commit(() => {
    discardCopy(folder, owned);
    clear();
  });
  return copy;
}

export function releaseProofRedo(frame: HistoryFrame, commit: Register) {
  if (frame.edit.kind !== 'participant') return;
  const { imports, folder } = frame.edit.undo;
  for (const item of imports) {
    const temp = item.redo;
    if (temp) commit(() => discardCopy(folder, temp));
  }
}

// During one history jump, an alias can refer to a proof whose managed path
// will only be republished by an earlier step. Verify its exact staged file.
export function proofReplayFiles() {
  const staged = new Map<string, string>();
  const key = ({ kind, id, relpath, sha256 }: ParticipantUndo['proofFiles'][number]) =>
    JSON.stringify([kind, id, relpath, sha256]);
  return ({ imports, proofFiles }: ParticipantUndo, undo: boolean) => {
    if (!undo)
      for (const item of imports) {
        if (!item.redo) continue;
        const file = proofFiles.find((file) => file.assetId === item.change.id);
        if (!file || file.sha256 !== item.digest || file.relpath !== item.relpath)
          throw Error('participant proof is stale');
        staged.set(key(file), item.redo.relpath);
      }
    return proofFiles.map((file) => ({ ...file, relpath: staged.get(key(file)) ?? file.relpath }));
  };
}
