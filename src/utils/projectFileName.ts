// Project display names only. Never rewrite a path or an import grant.
export function projectFileName(name: string) {
  const dot = name.lastIndexOf('.');
  return dot <= 0 ? name : name.slice(0, dot) + name.slice(dot).toLowerCase();
}
