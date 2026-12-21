import type { CaptureDate } from './capturePeriod';
export type BatchScalar<T> = { action: 'keep' | 'clear' } | { action: 'set'; value: T };
import type { MaterialRelations, MaterialPerson, MaterialTarget } from './materialTypes';
import type { AssetSnapshot } from './projectAssets';
export type BatchKind = MaterialTarget['kind'];
export type BatchSelection = { projectId: string; kind: BatchKind; ids: string[] };
export type BatchBasis = { id: string; expectedRevision: number; expectedGeneration: number };
export type BatchAction<T> = { action: 'keep' } | { action: 'add' | 'replace'; values: T[] };
export type BatchInput = {
  projectId: string;
  kind: BatchKind;
  operationId: string;
  targets: BatchBasis[];
  termRevisions: Record<string, number>;
  patch: {
    languages?: { action: 'keep' } | { action: 'add'; values: string[] };
    locationText?: BatchScalar<string>;
    coordinates?: BatchScalar<{ latitude: number; longitude: number }>;
    capturePeriod?: {
      startDate?: BatchScalar<CaptureDate>;
      endDate?: BatchScalar<CaptureDate>;
      range?: boolean;
    };
    people?: BatchAction<MaterialPerson>;
    genres?: BatchAction<string>;
    keywords?: BatchAction<string>;
  };
};
export type BatchRead = {
  projectId: string;
  kind: BatchKind;
  targets: (BatchBasis & {
    relations: MaterialRelations;
    languages?: AssetSnapshot['languages'];
    capture?: AssetSnapshot['capture'];
  })[];
  termRevisions: Record<string, number>;
};
export type BatchResult = {
  projectId: string;
  kind: BatchKind;
  changed: BatchBasis[];
  frameId: string | null;
  selectedCount: number;
  changedCount: number;
};
