interface LanguageNode {
  id: string;
  label: string;
  parentId?: string | null;
  iso6393?: string | null;
  glottocode?: string | null;
  aliases?: readonly string[];
}

export interface LanguagePath {
  id: string;
  aliases: readonly string[];
  label: string;
  path: string;
  parts: string[];
  root: string;
}

const normalize = (value: string) => value.trim().normalize('NFKC').toLowerCase();

/** Compute labels against the full directory before filtering by role or query.
 * These strings are for display only. Never copy them into a language definition. */
export const languagePathSeparator = ' › ';
export function languagePaths(nodes: readonly LanguageNode[], separator = languagePathSeparator) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const chains = new Map<string, LanguageNode[]>();
  const groups = new Map<string, LanguageNode[]>();
  for (const node of byId.values()) {
    const chain = [node];
    const seen = new Set([node.id]);
    let parent = node.parentId;
    while (parent && !seen.has(parent)) {
      const previous = byId.get(parent);
      if (!previous) break;
      seen.add(parent);
      chain.unshift(previous);
      parent = previous.parentId;
    }
    chains.set(node.id, chain);
    const key = chain.map((entry) => normalize(entry.label)).join(separator);
    const group = groups.get(key) ?? [];
    group.push(node);
    groups.set(key, group);
  }
  const labels = new Map<string, string>();
  for (const group of groups.values()) {
    const codes = (node: LanguageNode) =>
      [node.iso6393, node.glottocode].filter(Boolean).join(' · ');
    for (const node of group) {
      let label = node.label;
      if (group.length > 1) {
        const code = codes(node);
        if (code) label += ' · ' + code;
        const others = group.filter((other) => other.id !== node.id && codes(other) === code);
        if (others.length) {
          let length = 6;
          while (
            length < node.id.length &&
            others.some((other) => other.id.slice(0, length) === node.id.slice(0, length))
          )
            length++;
          label += ' · #' + node.id.slice(0, length);
        }
      }
      labels.set(node.id, label);
    }
  }

  const paths = new Map<string, LanguagePath>();
  // Resolve parents first so descendants inherit the same disambiguated label.
  // A user name may already contain a generated code or short ID.
  const occupied = new Set<string>();
  const ordered = [...chains.entries()].sort(
    ([a, left], [b, right]) => left.length - right.length || (a < b ? -1 : a > b ? 1 : 0),
  );
  for (const [id, chain] of ordered) {
    const parts = chain.map((entry) => labels.get(entry.id)!);
    const base = labels.get(id)!;
    let path = parts.join(separator);
    let length = Math.min(6, id.length);
    while (occupied.has(normalize(path))) {
      const suffix = id.slice(0, length) + (length > id.length ? '-' + (length - id.length) : '');
      const label = base + ' · #' + suffix;
      labels.set(id, label);
      parts[parts.length - 1] = label;
      path = parts.join(separator);
      length++;
    }
    occupied.add(normalize(path));
    paths.set(id, {
      id,
      aliases: byId.get(id)!.aliases ?? [],
      label: labels.get(id)!,
      path,
      parts,
      root: chain[0]!.id,
    });
  }
  return new Map([...byId.keys()].map((id) => [id, paths.get(id)!]));
}

export function matchesLanguage(query: string, terms: readonly string[]) {
  const key = normalize(query);
  return !key || terms.some((term) => normalize(term).includes(key));
}
