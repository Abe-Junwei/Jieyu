type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
export function scopeOwners(t: Tables) {
  for (const host of ['manuscript', 'asset']) {
    const ids = new Set(t[host === 'asset' ? 'project_assets' : 'manuscripts']!.map((r) => r.id));
    for (const suffix of ['people', 'roles', 'terms']) {
      const name = host + '_' + suffix;
      t[name] = t[name]!.filter((r) => ids.has(r.owner_id));
    }
  }
}
export function scopeTerms(t: Tables) {
  const terms = new Set(
    [...t.asset_roles!, ...t.manuscript_roles!, ...t.project_roles!].map((r) => r.role),
  );
  for (const r of [...t.asset_terms!, ...t.manuscript_terms!]) terms.add(r.term_id);
  t.participant_terms = t.participant_terms!.filter((r) => terms.has(r.id));
}
