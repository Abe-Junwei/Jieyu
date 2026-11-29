import path from 'node:path';

export const HELP_SCHEME = 'jieyu-help';
export const HELP_ORIGIN = `${HELP_SCHEME}://local`;
/** The guide's return button navigates here; the host intercepts it and closes the embedded view. */
export const HELP_RETURN_URL = `${HELP_ORIGIN}/__return__`;

const MIME: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

/** Help resources are a separate tree; never fall back to the project application. */
export function resolveHelpFile(
  root: string,
  value: string,
): { file: string; mime: string; route: string } | null {
  try {
    const url = new URL(value);
    if (url.protocol !== `${HELP_SCHEME}:` || url.host !== 'local' || url.username || url.password)
      return null;
    const route = decodeURIComponent(url.pathname);
    if (route.includes('\\') || route.includes('\0') || route.split('/').includes('..'))
      return null;
    const relative = route.replace(/^\//, '') + (route.endsWith('/') ? 'index.html' : '');
    const file = path.resolve(root, relative);
    const inside = path.relative(path.resolve(root), file);
    const mime = MIME[path.extname(file)];
    if (!mime || inside.startsWith('..') || path.isAbsolute(inside)) return null;
    return { file, mime, route: '/' + relative };
  } catch {
    return null;
  }
}

export function helpCsp(hashes: readonly string[]): string {
  const scripts = hashes.filter((hash) => /^'sha256-[A-Za-z0-9+/]{43}='$/.test(hash));
  return `default-src 'none'; script-src 'self' ${scripts.join(' ')}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; object-src 'none'; frame-src 'none'; form-action 'none'`;
}

export function allowedHelpExternal(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      ['github.com', 'oleafly.com', 'www.mpi.nl', 'www.fon.hum.uva.nl'].includes(url.hostname)
    );
  } catch {
    return false;
  }
}
