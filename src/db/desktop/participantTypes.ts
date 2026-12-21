import type { Profile } from './speakers';
import type { ProfileField } from './personFieldNames';
import type { CustomFieldDefinition } from './customFields';

export const participantRoles = [
  'speaker',
  'interviewee',
  'researcher',
  'recordist',
  'camera',
  'transcriber',
  'translator',
  'annotator',
  'proofreader',
  'consultant',
  'principal',
  'assistant',
] as const;
export type ParticipantRole = {
  id: string;
  label: string;
  builtin: 0 | 1;
  materialOnly?: boolean;
  ordinal?: number;
};
export type ParticipantLanguage = {
  id: string;
  languageId: string | null;
  externalLabel: string | null;
  relationship: string | null;
  fromChildhood: boolean;
  acquiredAge: number | null;
  proficiency: string | null;
  frequency: string | null;
  contexts: string | null;
  listening: string | null;
  speaking: string | null;
  reading: string | null;
  writing: string | null;
};
export type ParticipantEvidence = {
  /** Draft-only input. The saved relation contains only the resolved asset ID and range. */
  local?:
    | { kind: 'new'; candidateId: string; displayName: string; sourceText: string | null }
    | { kind: 'reuse'; candidateId: string; assetExpectedRevision: number };
  assetId: string;
  sha256: string;
  startMs: number | null;
  endMs: number | null;
};
// The storage snapshot retains absence of project_members for exact history replay.
export type ParticipantSnapshot = {
  fields: Partial<Pick<Profile, ProfileField>>;
  projectRoles: string[] | null;
  newRoles: string[];
  languages: ParticipantLanguage[];
  evidence: ParticipantEvidence[];
  fieldValues: Record<string, unknown>;
};
export type ParticipantData = Omit<ParticipantSnapshot, 'projectRoles'> & {
  projectRoles: string[];
};
export type ParticipantSave = { operationId: string; basis: string; id: string | null } & (
  { action: 'save'; data: ParticipantData } | { action: 'delete' }
);
export type ParticipantRow = {
  id: string;
  code: string;
  name: string | null;
  pseudonym: string | null;
  roles: ParticipantRole[];
  restricted: boolean;
};
export type ParticipantMaterial = {
  unknownTime?: boolean;
  collectedOn?: string | null;
  id: string;
  kind: string;
  label: string;
  roles: ParticipantRole[];
  spoken: number;
  addressed: number;
  durationMs: number;
};
export type ParticipantDetail = {
  nextCode?: string;
  id: string | null;
  basis: string;
  data: ParticipantData;
  restricted: boolean;
  roles: ParticipantRole[];
  assets: { id: string; label: string; sha256: string; durationMs: number | null }[];
  languages: { id: string; label: string; aliases?: string[] }[];
  definitions: CustomFieldDefinition[];
  materials: ParticipantMaterial[];
  durationMs: number;
  referenced: boolean;
};
