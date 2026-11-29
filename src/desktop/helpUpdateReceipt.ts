import type { HelpUpdateCatalog, HelpUpdateSnapshot } from './helpUpdateState';
export type HelpUpdateReceipt = {
  token: string;
  ids: string[];
  features: string[];
  catalog: HelpUpdateCatalog;
};
export function makeHelpUpdateReceipt(
  token: string,
  catalog: HelpUpdateCatalog,
  state: HelpUpdateSnapshot,
): HelpUpdateReceipt {
  return { token, ids: [...state.unreadIds], features: [...state.newFeatureIds], catalog };
}
/** Called only for the active help WebContents, before allowing any navigation. */
export function parseHelpUpdateAction(
  value: string,
  source: string,
  receipt: HelpUpdateReceipt | null,
): { seen: string[]; features: string[] } | null {
  if (!receipt) return null;
  try {
    const url = new URL(value),
      from = new URL(source);
    if (
      url.origin !== from.origin ||
      url.protocol !== 'jieyu-help:' ||
      url.host !== 'local' ||
      from.protocol !== 'jieyu-help:' ||
      from.host !== 'local' ||
      url.username ||
      url.password ||
      from.username ||
      from.password
    )
      return null;
    if (url.searchParams.get('receipt') !== receipt.token || url.hash) return null;
    if (url.pathname === '/__updates_viewed__') {
      if (from.pathname !== '/updates.html' && from.pathname !== '/update-history.html')
        return null;
      const ids = (url.searchParams.get('ids') ?? '').split(',');
      if (!ids.length || ids.some((id) => !receipt.ids.includes(id))) return null;
      return { seen: [...new Set(ids)], features: [] };
    }
    if (url.pathname === '/__feature_opened__') {
      const feature = url.searchParams.get('feature');
      if (!feature || !receipt.features.includes(feature)) return null;
      const change = receipt.catalog.batches
        .flatMap((b) => b.changes)
        .find((c) => c.featureId === feature);
      if (!change) return null;
      const target = new URL(change.url, 'jieyu-help://local');
      if (from.pathname !== target.pathname || from.hash !== target.hash) return null;
      return { seen: [], features: [feature] };
    }
    return null;
  } catch {
    return null;
  }
}
