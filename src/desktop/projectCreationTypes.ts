import type { ConfiguredProjectInput } from '../db/desktop/projectCreation';
import type { CreationAuthority, CreationState } from './skeleton/projectCreation';
import type {
  CreationHistoryEntry,
  CreationHistorySnapshot,
} from './skeleton/projectCreationHistory';
export type { CreationAuthority, CreationState };
export type CreationAction =
  | 'create'
  | 'resume'
  | 'inspect'
  | 'cancel'
  | 'abandon'
  | 'prepare-history'
  | 'list-history'
  | 'compact-history'
  | 'abandon-history'
  | 'clear-history'
  | 'read-history';
export type CreationRejection = {
  state: 'rejected';
  code: 'unsupported-format' | 'invalid-request' | 'target-exists' | 'not-delivered';
};
export type CreationReply =
  | CreationState
  | CreationRejection
  | { state: 'history-request'; input: ConfiguredProjectInput; parentIdentity: string }
  | { state: 'history-ready'; generation: string }
  | { state: 'history'; snapshot: CreationHistorySnapshot }
  | { state: 'history-compacted'; count: number }
  | { state: 'history-updated' | 'history-cleared' };
export type ProjectCreationFields = Pick<
  ConfiguredProjectInput,
  | 'title'
  | 'objectLanguages'
  | 'workingLanguages'
  | 'newLanguages'
  | 'newOrthographies'
  | 'languageDisplays'
  | 'fieldValues'
>;
export type ProjectCreationResult = CreationState | CreationRejection | { state: 'stale' };
export type ProjectCreationLocation =
  | { status: 'granted'; grantId: string; parentPath: string }
  | { status: 'cancelled' | 'stale' | 'unavailable' };
export type CreatedProjectOpen =
  | { status: 'opened'; sessionId: string; recentProjectsUnavailable?: true }
  | { status: 'stale' | 'not-ready' | 'unavailable' };

export type ProjectCreationRecovery =
  | {
      status: 'granted';
      grantId: string;
      parentPath: string;
      name: string;
      result: ProjectCreationResult;
    }
  | { status: 'cancelled' | 'stale' | 'unavailable' };

export interface ProjectCreationHistoryView {
  reviewId: string;
  entries: Omit<CreationHistoryEntry, 'files' | 'digest'>[];
}
export type ProjectCreationHistoryResult =
  { status: 'ready'; view: ProjectCreationHistoryView } | { status: 'unavailable' | 'stale' };
export type ProjectCreationHistoryChange = { status: 'updated' | 'unavailable' | 'stale' };
