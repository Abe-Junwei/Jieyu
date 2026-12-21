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
export function languagePaths(nodes: readonly LanguageNode[], separator = ' / ') {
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
  for (const [id, chain] of chains) {
    const parts = chain.map((entry) => labels.get(entry.id)!);
    paths.set(id, {
      id,
      aliases: byId.get(id)!.aliases ?? [],
      label: labels.get(id)!,
      path: parts.join(separator),
      parts,
      root: chain[0]!.id,
    });
  }
  return paths;
}

export function matchesLanguage(query: string, terms: readonly string[]) {
  const key = normalize(query);
  return !key || terms.some((term) => normalize(term).includes(key));
}
