import { languagePathSeparator as separator } from './languagePaths';

/** `root` is the stored token for the default: the node's own registered name. */
export type LanguageDisplayMode = 'root' | 'path' | 'custom';

/** One setting per language and project. Both project roles read the same row. */
export interface LanguageDisplay {
  languageId: string;
  mode: LanguageDisplayMode;
  customValue: string | null;
}

interface RegisteredLanguage {
  id: string;
  label: string;
  parentId?: string | null;
  iso6393?: string | null;
  glottocode?: string | null;
}

const key = (value: string) => value.trim().normalize('NFKC').toLowerCase();

/** What a typed display name means, given the node's registered names from the outermost in. */
export function languageDisplayFor(
  languageId: string,
  value: string,
  parts: readonly string[],
): LanguageDisplay {
  const same = (name: string) => value === name.trim().normalize('NFC');
  if (same(parts.at(-1)!)) return { languageId, mode: 'root', customValue: null };
  if (same(parts.join(separator))) return { languageId, mode: 'path', customValue: null };
  return { languageId, mode: 'custom', customValue: value };
}

function duplicated(values: ReadonlyMap<string, string>, compare = key): Set<string> {
  const groups = new Map<string, string[]>();
  for (const [id, value] of values)
    groups.set(compare(value), [...(groups.get(compare(value)) ?? []), id]);
  return new Set([...groups.values()].filter((ids) => ids.length > 1).flat());
}

/**
 * Names for languages shown side by side. Pass only the ids that appear together:
 * the registered path is added when two of them would otherwise read the same.
 * Results are for rendering and are never saved. Ids missing from the directory are left out.
 */
export function languageDisplayNames(
  nodes: readonly RegisteredLanguage[],
  displays: readonly LanguageDisplay[],
  ids: readonly string[],
  annotate: (name: string, detail: string) => string,
): Map<string, string> {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const settings = new Map(displays.map((row) => [row.languageId, row]));
  const base = new Map<string, string>();
  // Registered names that may explain the display name, outermost first.
  const details = new Map<string, string[]>();
  for (const id of new Set(ids)) {
    const chain: string[] = [];
    const seen = new Set<string>();
    let node = byId.get(id);
    while (node && !seen.has(node.id)) {
      seen.add(node.id);
      chain.unshift(node.label);
      node = node.parentId ? byId.get(node.parentId) : undefined;
    }
    if (chain.length === 0) continue;
    const setting = settings.get(id);
    const mode = setting?.mode ?? 'root';
    const own = chain.at(-1)!;
    switch (mode) {
      case 'root':
        base.set(id, own);
        details.set(id, chain.slice(0, -1));
        break;
      case 'path':
        base.set(id, chain.join(separator));
        details.set(id, []);
        break;
      case 'custom':
        base.set(id, setting?.customValue ?? own);
        details.set(id, chain);
        break;
      default: {
        const unknown: never = mode;
        throw new Error(`unknown language display mode: ${String(unknown)}`);
      }
    }
  }

  const names = new Map(base);
  const suffix = (id: string, length: number) => details.get(id)!.slice(-length).join(separator);
  for (const id of duplicated(base)) {
    const rivals = [...base.keys()].filter(
      (other) => other !== id && key(base.get(other)!) === key(base.get(id)!),
    );
    const longest = details.get(id)!.length;
    let length = Math.min(1, longest);
    while (
      length < longest &&
      rivals.some((other) => key(suffix(other, length)) === key(suffix(id, length)))
    )
      length++;
    if (length > 0) names.set(id, annotate(base.get(id)!, suffix(id, length)));
  }

  // Identical registered paths: fall back to the codes, then to a short id.
  for (const id of duplicated(names)) {
    const { iso6393, glottocode } = byId.get(id)!;
    const code = [iso6393, glottocode].filter(Boolean).join(' · ');
    if (code) names.set(id, `${names.get(id)!} · ${code}`);
  }
  // Ids may differ only by case or width, so they are compared exactly.
  const exact = (value: string) => value;
  for (let left = duplicated(names); left.size > 0; left = duplicated(names, exact)) {
    const plain = new Map([...left].map((id) => [id, names.get(id)!]));
    const longest = Math.max(...[...left].map((id) => id.length));
    let length = 6;
    const tags = () =>
      new Set([...plain].map(([id, name]) => `${key(name)}#${id.slice(0, length)}`));
    while (length < longest && tags().size < plain.size) length++;
    for (const [id, name] of plain) names.set(id, `${name} · #${id.slice(0, length)}`);
  }
  return names;
}
