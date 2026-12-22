import type { createDesktopClient, ProfileChange } from '../app/desktopProjectReadPageAccess';
import type { useDesktopMetadataController } from './useDesktopMetadataController';
type Model = ReturnType<typeof useDesktopMetadataController>;
import type { ProjectLanguage } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';

export type InfoDirectoryLayout = {
  leave: ReturnType<typeof import('./useProjectRecordLeave').useProjectRecordLeave>;
  collapsed: Map<string, Set<string>>;
  profiles: Map<string, ProjectLanguage>;
  schemes: Map<string, string>;
  setSchemes: (value: Map<string, string>) => void;
  footer: React.ReactNode;
};
export interface Props {
  layout?: InfoDirectoryLayout;
  host: DesktopReadHost;
  sessionId: string;
  model: DirectoryContext['model'];
  openDetail: boolean;
  manageSchemes: () => void;
  tab: 'languages' | 'distribution' | 'usage' | 'orthographies';
  selectedNode: string;
  selectNode: (id: string) => void;
}
export type DirectoryResult = {
  rulesSaved?: 'saved' | 'enabled' | 'disabled';
  switched?: boolean;
  revision?: number;
  select?: string;
  schemeId?: string;
} | void;
export type VarietyPreview = { drafts: import('./useLanguageDraft').Draft[]; removed: string[] };
export interface DirectoryContext {
  previewVarieties?: (preview: VarietyPreview | undefined) => void;
  manageSchemes: () => void;
  chooseLanguage: (id: string) => void;
  host: DesktopReadHost;
  language: ProjectLanguage;
  rootId: string;
  label: string;
  client: ReturnType<typeof createDesktopClient>;
  sessionId: string;
  model: Model;
  editing: string;
  edit: (id: string, restore?: string) => void;
  failure: string;
  clearFailure: () => void;
  saving: boolean;
  run: (write: (operationId: string) => Promise<DirectoryResult>) => void;
  save: (change: ProfileChange) => void;
}
