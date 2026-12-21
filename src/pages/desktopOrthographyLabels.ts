export function readOrthographyRows(
  result: unknown,
): { id: string; name: Record<string, string>; scriptTag: string }[] {
  if (!Array.isArray(result)) return [];
  return result.flatMap((row) => {
    if (typeof row !== 'object' || row === null) return [];
    const item = row as { id?: unknown; name?: unknown; scriptTag?: unknown };
    if (typeof item.id !== 'string' || typeof item.scriptTag !== 'string') return [];
    if (typeof item.name !== 'object' || item.name === null) return [];
    const name: Record<string, string> = {};
    for (const [key, value] of Object.entries(item.name)) {
      if (typeof value === 'string') name[key] = value;
    }
    return [{ id: item.id, name, scriptTag: item.scriptTag }];
  });
}

export function labelOf(name: Record<string, string> | undefined, locale: string): string {
  if (name === undefined) return '';
  const preferred = locale.startsWith('zh') ? name.zh : name.en;
  return (preferred ?? name.zh ?? name.en ?? Object.values(name)[0] ?? '').trim();
}
