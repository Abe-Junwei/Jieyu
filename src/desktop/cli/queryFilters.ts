import { assetSchemas } from './assetSchemas';
import { peopleSchemas } from './peopleSchemas';
import { fieldSchemas } from './fieldSchemas';
import type { ReadQuery } from '../../db/desktop/operationContract';
export const filteredSchemas = { ...assetSchemas, ...peopleSchemas, ...fieldSchemas };
export const samples: Record<keyof typeof filteredSchemas, Record<string, string>> = {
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
