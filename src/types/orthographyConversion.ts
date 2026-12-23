import type { CustomFieldDefinition } from '../db/desktop/customFields';
export type ConversionInput = {
  manuscriptId: string;
  inputLayerId: string;
  name: string;
  targets: { languageId: string; targetId: string }[];
  fieldValues: Record<string, unknown>;
};
export type ConversionCommit = ConversionInput & { baseline: string };
export type ConversionRow = {
  unitId: string;
  startMs?: number | null;
  blocked?: 'pending' | 'empty' | 'source';
  matched?: { start: number; end: number }[];
  before: string;
  after: string;
  unmatched: { start: number; end: number }[];
};
export type ConversionPreview = {
  directions: Pick<
    ConversionOptions['directions'][number],
    'languageId' | 'sourceId' | 'targetId' | 'bridgeId'
  >[];
  page?: number;
  firstBlocked?: { index: number; unitId: string };
  baseline: string;
  total: number;
  hits: number;
  unmatched: number;
  rows: ConversionRow[];
  compatibility: boolean;
  existingNames: string[];
  hostLayerId: string;
  definitions: CustomFieldDefinition[];
  invalidFields: string[];
  blocked: 'pending' | 'noChange' | 'name' | 'direction' | 'empty' | 'source' | null;
};
export type ConversionResult = { layerId: string; undone: boolean };
export type ConversionOptions = {
  sourceLabels?: { source: Record<string, string>; target: Record<string, string> }[];
  sourceInputName?: Record<string, string>;
  source?: import('./conversionSource').ConversionSource | null;
  members: {
    sourceName?: Record<string, string>;
    languageId: string;
    languageName: Record<string, string>;
  }[];
  inputName: Record<string, string>;
  hostName: Record<string, string>;
  updatedAt: string;
  directions: {
    languageId: string;
    languageName: Record<string, string>;
    sourceId: string;
    sourceName: Record<string, string>;
    targetId: string;
    targetName: Record<string, string>;
    bridgeId: string;
    preferred: boolean;
    normalization: string;
    existingNames: string[];
  }[];
};
