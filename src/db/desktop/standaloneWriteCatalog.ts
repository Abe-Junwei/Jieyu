import { layerCreateWrites } from './standaloneLayerCreate';
import { hostsWrites } from './standaloneHosts';
import { laneWrites } from './standaloneLane';
import { textNotesWrites } from './standaloneTextNotes';
import { reminderWrites } from './standaloneReminder';
import { assetWrites } from './standaloneAsset';
import { catalogWrites } from './standaloneCatalog';
import { metadataWrites } from './standaloneMetadata';
import { rangeReviewWrites } from './standaloneRangeReview';
import { recordWrites } from './standaloneRecord';
import { languageWrites } from './standaloneLanguage';
import { unitFlagWrites } from './standaloneUnitFlags';
import { pointWrites } from './standalonePoint';
import { noteWrites } from './standaloneNote';
import { namingWrites } from './standaloneNaming';

const layerWrites = [...layerCreateWrites, ...hostsWrites, ...laneWrites] as const;
const segmentWrites = [
  ...pointWrites,
  ...noteWrites,
  ...textNotesWrites,
  ...unitFlagWrites,
  ...rangeReviewWrites,
  ...recordWrites,
  ...languageWrites,
] as const;
export const editWrites = [
  ...layerWrites,
  ...segmentWrites,
  ...namingWrites,
  ...reminderWrites,
  ...assetWrites,
  ...catalogWrites,
  ...metadataWrites,
] as const;
export type EditWrite = (typeof editWrites)[number];
