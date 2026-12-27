import { catalogSchemas } from './catalogSchemas';
import { languageUseSchemas } from './languageUseSchemas';
import { layerLanguageSchemas } from './layerLanguageSchemas';
import { assetSchemas } from './assetSchemas';
import { peopleSchemas } from './peopleSchemas';
import { fieldSchemas } from './fieldSchemas';
import type { ReadQuery } from '../../db/desktop/operationContract';
export const filteredSchemas = {
  ...assetSchemas,
  ...peopleSchemas,
  ...fieldSchemas,
  ...catalogSchemas,
  ...languageUseSchemas,
  ...layerLanguageSchemas,
};
export const samples: Record<keyof typeof filteredSchemas, Record<string, string>> = {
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
