/** Immutable historical facts. None of these IDs imply a live foreign key. */
export interface ConversionSource {
  version: 1;
  inputLayerId: string;
  inputDigest: string;
  generatedAt: string;
  directions: Array<{
    languageId: string;
    sourceId: string;
    sourceRevision: number;
    targetId: string;
    targetRevision: number;
    bridgeId: string;
    bridgeRevision: number;
    rulesDigest: string;
    configDigest: string;
  }>;
}
