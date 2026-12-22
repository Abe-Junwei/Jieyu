import type { LayerDefaultRestore } from '../db/desktop/layerStructure';
export type RecycleKind = 'manuscript' | 'layer' | 'recording' | 'asset';
export type PurgeVersion = { generation: number; revision: number | null };
export type CenterItem = {
  id: string;
  kind: RecycleKind | 'backup';
  title: Record<string, string>;
  retainUntil: string | null;
  cleanupUnknown?: boolean;
  importRetracted?: true;
  version?: PurgeVersion;
  backupType?: 'daily' | 'source-alignment';
  backupLocation?: string;
  createdAt?: string | null;
  defaultConflict?: { id: string; name: Record<string, string> };
};
export type CenterProject = {
  key: string;
  projectId: string;
  location: string;
  title: Record<string, string>;
  status: 'ready' | 'busy' | 'missing' | 'identity' | 'failed';
  backupStatus: 'ready' | 'failed';
  deleted: CenterItem[];
  backups: CenterItem[];
};
export type CenterSnapshot = {
  projects: CenterProject[];
  lastRestore?: { token: string; folder: string; projectKey: string; backupId: string };
};
export type ProjectCenterRequest =
  | { action: 'list'; scope: 'recycle' | 'backups' }
  | {
      action: 'restore-item';
      projectKey: string;
      kind: RecycleKind;
      id: string;
      defaultConflict?: LayerDefaultRestore;
    }
  | {
      action: 'purge-item';
      version: PurgeVersion;
      projectKey: string;
      kind: 'asset' | 'manuscript';
      id: string;
    }
  | { action: 'restore-backup'; projectKey: string; backupId: string }
  | { action: 'open-restored'; token: string; expectedSessionId: string | null }
  | { action: 'relocate'; projectKey: string };
export type ProjectCenterResult =
  | { status: 'listed'; snapshot: CenterSnapshot }
  | {
      status: 'done';
      affectedSessionId?: string;
      relocatedFrom?: string;
      relocatedTo?: string;
    }
  | { status: 'cancelled' }
  | { status: 'rejected'; reason: 'destination-not-empty'; folder: string }
  | { status: 'restored'; token: string; folder: string }
  | { status: 'opened'; sessionId: string };
