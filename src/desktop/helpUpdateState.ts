export type HelpUpdateChange = {
  id: string;
  kind: 'new' | 'improved' | 'fixed' | 'tutorial';
  title: string;
  summary: string;
  articleId: string;
  url: string;
  featureId?: string;
};
export type HelpUpdateBatch = {
  id: string;
  sequence: number;
  version: string;
  date: string;
  changes: HelpUpdateChange[];
};
export type HelpUpdateCatalog = { schema: 1; batches: HelpUpdateBatch[] };
export type HelpUpdatePreferences = {
  schema: 1;
  baselineIds: string[];
  viewedIds: string[];
  openedFeatureIds: string[];
};
export type HelpUpdateSnapshot = {
  unreadIds: string[];
  newFeatureIds: string[];
  persistenceFailed: boolean;
};
export function helpChanges(catalog: HelpUpdateCatalog): HelpUpdateChange[] {
  return catalog.batches.flatMap((batch) => batch.changes);
}
export function latestHelpBatch(catalog: HelpUpdateCatalog): HelpUpdateBatch | undefined {
  return [...catalog.batches].sort((a, b) => b.sequence - a.sequence)[0];
}
export function initialHelpUpdatePreferences(catalog: HelpUpdateCatalog): HelpUpdatePreferences {
  return {
    schema: 1,
    baselineIds: helpChanges(catalog).map((c) => c.id),
    viewedIds: [],
    openedFeatureIds: [],
  };
}
export function parseHelpUpdatePreferences(value: unknown): HelpUpdatePreferences | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (row.schema !== 1) return null;
  const valid = (v: unknown): v is string[] =>
    Array.isArray(v) &&
    v.length <= 10000 &&
    v.every((s) => typeof s === 'string' && /^[a-z][a-z0-9-]*$/.test(s));
  if (!valid(row.baselineIds) || !valid(row.viewedIds) || !valid(row.openedFeatureIds)) return null;
  return {
    schema: 1,
    baselineIds: [...new Set(row.baselineIds)],
    viewedIds: [...new Set(row.viewedIds)],
    openedFeatureIds: [...new Set(row.openedFeatureIds)],
  };
}
export function helpUpdateSnapshot(
  catalog: HelpUpdateCatalog,
  prefs: HelpUpdatePreferences,
  persistenceFailed = false,
): HelpUpdateSnapshot {
  const baseline = new Set(prefs.baselineIds);
  const viewed = new Set(prefs.viewedIds);
  const opened = new Set(prefs.openedFeatureIds);
  return {
    unreadIds: helpChanges(catalog)
      .filter((c) => !baseline.has(c.id) && !viewed.has(c.id))
      .map((c) => c.id),
    newFeatureIds: [
      ...new Set(
        (latestHelpBatch(catalog)?.changes ?? []).flatMap((c) =>
          c.featureId && !baseline.has(c.id) && !opened.has(c.featureId) ? [c.featureId] : [],
        ),
      ),
    ],
    persistenceFailed,
  };
}
/** Confirm only members of the rendered snapshot; never use a maximum version watermark. */
export function confirmHelpUpdates(
  catalog: HelpUpdateCatalog,
  prefs: HelpUpdatePreferences,
  seen: readonly string[],
  features: readonly string[],
): HelpUpdatePreferences {
  const changes = helpChanges(catalog);
  const allowedIds = new Set(changes.map((c) => c.id));
  const allowedFeatures = new Set(changes.flatMap((c) => (c.featureId ? [c.featureId] : [])));
  return {
    ...prefs,
    viewedIds: [...new Set([...prefs.viewedIds, ...seen.filter((id) => allowedIds.has(id))])],
    openedFeatureIds: [
      ...new Set([...prefs.openedFeatureIds, ...features.filter((id) => allowedFeatures.has(id))]),
    ],
  };
}
