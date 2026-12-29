import { workspaceSchemas } from './workspaceSchemas';
import { conversionSchema } from './conversionCommand';
import { namingSchemas } from './namingSchemas';
import { overviewSchemas } from './overviewSchemas';
import { materialSchemas } from './materialSchemas';
import type { z } from 'zod';
import { recordingSchemas } from './recordingSchemas';
import { mediaSchemas } from './mediaSchemas';
import { noteSchemas } from './noteSchemas';
import { catalogSchemas } from './catalogSchemas';
import { languageUseSchemas } from './languageUseSchemas';
import { layerLanguageSchemas } from './layerLanguageSchemas';
import { assetSchemas } from './assetSchemas';
import { peopleSchemas } from './peopleSchemas';
import { fieldSchemas } from './fieldSchemas';
import type { ReadQuery } from '../../db/desktop/operationContract';
import { segmentSchema } from './segmentSchema';
export const filteredSchemas = {
  'workspace.filterSegments': segmentSchema,
  ...workspaceSchemas,
  'layers.previewConversion': conversionSchema,
  ...recordingSchemas,
  ...mediaSchemas,
  ...noteSchemas,
  ...materialSchemas,
  ...overviewSchemas,
  ...namingSchemas,
  ...assetSchemas,
  ...peopleSchemas,
  ...fieldSchemas,
  ...catalogSchemas,
  ...languageUseSchemas,
  ...layerLanguageSchemas,
};
export const samples: Record<keyof typeof filteredSchemas, Record<string, string>> = {
  'workspace.filterSegments': { manuscriptId: 'm', notes: 'present' },
  'layers.listLaneLocks': { manuscriptId: 'm' },
  'manuscripts.readSourceAlignment': { manuscriptId: 'm' },
  'units.previewFrameEdges': { manuscriptId: 'm', unitId: 'u', timeMs: '500' },
  'layers.previewConversion': {
    manuscriptId: 'm',
    layerId: 'l',
    name: 'Converted',
    targets: '[{"languageId":"lang","targetId":"o"}]',
  },
  'notes.list': { manuscriptId: 'm', layerId: 'l', unitId: 'u', kind: 'unit' },
  'points.list': { manuscriptId: 'm' },
  'media.list': {},
  'recordings.list': { manuscriptId: 'm', layerId: 'audio' },
  'recordings.listTargets': { manuscriptId: 'm', layerId: 'audio' },
  'recordings.planTranscription': {
    manuscriptId: 'm',
    layerId: 'audio',
    unitId: 'u',
    targetLayerId: 'l',
  },
  'material.options': { kind: 'manuscript', id: 'm' },
  'project.overview': {},
  'naming.list': {},
  'naming.preview': { presetId: 'p', filename: 'Test.PNG' },
  'naming.previewManuscript': { name: 'Test' },
  'catalog.listLanguages': {},
  'catalog.getLanguage': { languageId: 'lang' },
  'orthographies.list': { languageId: 'lang' },
  'bridges.list': {},
  'metadata.languageUses': { ids: 'lang', role: 'object' },
  'metadata.languageRemoval': { ids: 'lang' },
  'layers.listLinks': { manuscriptId: 'm' },
  'layers.listLanguageMembers': { manuscriptId: 'm', layerId: 'l' },
  'layers.conversionOptions': { manuscriptId: 'm', layerId: 'l' },
  'units.language.get': { manuscriptId: 'm', layerId: 'l', unitId: 'u' },
  'participants.directory': {},
  'participants.detail': { participantId: 'p' },
  'assets.catalog': {},
  'assets.get': { assetId: 'a' },
  'assets.uses': { assetId: 'a' },
  'assets.manuscriptAttachments': { manuscriptId: 'm' },
  'assets.reminders': {},
  'assets.targets': { kind: 'manuscript' },
  'fieldwork.read': { kind: 'manuscript', ids: 'm1,m2' },
  'customFields.listDefinitions': {},
  'customFields.searchReferences': { definitionId: 'd' },
};
export function flags(spec: ReadQuery) {
  if ('filtered' in spec)
    return Object.fromEntries(
      Object.keys(filteredSchemas[spec.command].input.shape).map((key) => [
        key,
        key.replace(/Id$/, '').replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()),
      ]),
    );
  return { manuscriptId: 'manuscript', layerId: 'layer', unitId: 'unit' } as Record<string, string>;
}

// Keep the shared protocol fields separate from the growing command union.
export type QueryProtocol = {
  scope: 'project';
  protocol: 'json';
  projectWrite: false;
  network: false;
  authorization: 'explicitProjectPath';
  undo: 'none';
  receipt: 'none';
  preview: null;
  options: Record<string, string>;
  pagination: null | {
    defaultLimit: number;
    maxLimit: number;
    order: 'desktop';
    continueWith: '--cursor';
    restartOn: 'staleCursor';
  };
  exitCodes: Record<string, number>;
  inputSchema: ReturnType<typeof z.toJSONSchema<z.ZodType>>;
  outputSchema: ReturnType<typeof z.toJSONSchema<z.ZodType>>;
  examples: {
    valid: Record<string, string | number>;
    invalid: Record<string, string | number>;
    argv: string[];
  };
};
