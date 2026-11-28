import { createHash } from 'node:crypto';
import { readFileSync, existsSync, readdirSync, lstatSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMarkdownRenderer } from 'vitepress';

export const guideMarkdownOptions = { container: { infoLabel: '说明', tipLabel: '提示', warningLabel: '注意', dangerLabel: '风险', detailsLabel: '详细说明' } };

export const guideRoot = fileURLToPath(new URL('..', import.meta.url));
export const repoRoot = path.resolve(guideRoot, '..');
export const digest = (value) => createHash('sha256').update(value).digest('hex');
export function localFile(root, relative) {
  if (typeof relative !== 'string' || relative.includes('\\') || relative.includes('\0'))
    throw new Error(`Invalid local path: ${relative}`);
  const file = path.resolve(root, relative);
  const tail = path.relative(root, file);
  if (!tail || tail.startsWith('..') || path.isAbsolute(tail)) throw new Error(`Path escapes root: ${relative}`);
  for (let at = file; at !== root; at = path.dirname(at)) {
    if (existsSync(at) && lstatSync(at).isSymbolicLink()) throw new Error(`Symlink is not a guide asset: ${relative}`);
  }
  return file;
}
export function filesBelow(root) {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const at = path.join(root, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Symlink is not a guide input: ${at}`);
    return entry.isDirectory() ? filesBelow(at) : [at];
  }).sort();
}
export function hasScopeNotice(source) {
  const lines = source.replace(/^---\n[\s\S]*?\n---\n/, '').split('\n').map((l) => l.trim()).filter(Boolean);
  return /^# /.test(lines[0] ?? '') && /^::: info (适用范围|Scope)$/.test(lines[1] ?? '');
}
export function pagePath(source) {
  return '/' + source.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '.html');
}
export function selectedArticles(manifest, preview = false) {
  return manifest.articles.filter((article) => preview || article.state !== 'draft');
}

/** Same bytes VitePress staging uses for build-info.contentDigest. */
export function guideContentDigest(root, articles, pages) {
  const parts = [];
  for (const article of articles) {
    parts.push(article.source + '\0' + readFileSync(path.join(root, 'src', article.source)));
    const page = pages.get(article.url);
    if (!page) continue;
    for (const match of page.html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)) {
      const relative = decodeURIComponent(new URL(match[1], 'https://guide.invalid' + article.url).pathname.slice(1));
      parts.push(`public/${relative}\0` + readFileSync(path.join(root, 'src', 'public', relative)));
    }
  }
  return digest(parts.join('\0'));
}
export async function readGuide(root = guideRoot) {
  const manifest = JSON.parse(readFileSync(path.join(root, 'guide.json'), 'utf8'));
  if (manifest.schema !== 1 || !Array.isArray(manifest.articles) || !Array.isArray(manifest.scenarios))
    throw new Error('Invalid guide manifest');
  const ids = new Set(); const sources = new Set(); const scenarios = new Map();
  for (const scene of manifest.scenarios) {
    if (!/^[a-z][a-z0-9-]+$/.test(scene.id) || scenarios.has(scene.id)) throw new Error(`Duplicate/invalid scenario: ${scene.id}`);
    const spec = readFileSync(localFile(path.resolve(root, '..'), scene.testFile), 'utf8');
    if (!scene.testTitle || spec.split(scene.testTitle).length !== 2) throw new Error(`Scenario must identify one test: ${scene.id}`);
    if (!Array.isArray(scene.sourcePaths) || scene.sourcePaths.length === 0) throw new Error(`Missing impact paths: ${scene.id}`);
    for (const file of scene.sourcePaths) if (!existsSync(localFile(path.resolve(root, '..'), file))) throw new Error(`Missing impact path: ${file}`);
    scenarios.set(scene.id, scene);
  }
  const renderer = await createMarkdownRenderer(path.join(root, 'src'), guideMarkdownOptions);
  const pages = new Map();
  for (const article of manifest.articles) {
    if (!/^[a-z][a-z0-9-]*$/.test(article.id) || ids.has(article.id)) throw new Error(`Duplicate/invalid article ID: ${article.id}`);
    if (!['draft', 'boundary', 'verified'].includes(article.state)) throw new Error(`Unknown article state: ${article.id}`);
    if (!article.source.endsWith('.md') || sources.has(article.source)) throw new Error(`Duplicate/invalid article source: ${article.source}`);
    const source = readFileSync(localFile(path.join(root, 'src'), article.source), 'utf8');
    const env = { path: article.source, relativePath: article.source };
    const html = renderer.render(source, env);
    if (typeof env.frontmatter?.title !== 'string') throw new Error(`Missing title: ${article.source}`);
    if (!Array.isArray(article.scenarios)) throw new Error(`Missing scenario list: ${article.id}`);
    for (const id of article.scenarios) if (!scenarios.has(id)) throw new Error(`Unknown scenario ${id}: ${article.id}`);
    if (article.state === 'verified' && !article.scenarios.length) throw new Error(`Verified article has no scenario: ${article.id}`);
    if (article.state === 'boundary' && !hasScopeNotice(source)) throw new Error(`Boundary article needs a scope notice after its heading: ${article.id}`);
    article.title = env.frontmatter.title;
    article.url = pagePath(article.source);
    ids.add(article.id); sources.add(article.source);
    pages.set(article.url, { html, source, article });
  }
  for (const [topic, target] of Object.entries(manifest.topics ?? {})) {
    const [articleId, anchor] = String(target).split('#');
    const page = [...pages.values()].find((p) => p.article.id === articleId);
    if (!/^[a-z][a-z0-9-]*$/.test(topic) || !anchor || !page || !page.html.includes(`id="${anchor}"`)) throw new Error(`Invalid help topic: ${topic}`);
    if (page.article.state === 'draft') throw new Error(`Help topic points at a draft article: ${topic}`);
  }
  for (const file of filesBelow(path.join(root, 'src')).filter((f) => f.endsWith('.md'))) {
    const relative = path.relative(path.join(root, 'src'), file).replaceAll(path.sep, '/');
    if (!sources.has(relative)) throw new Error(`Article not classified: ${relative}`);
  }
  validatePages(root, selectedArticles(manifest), pages);
  return { manifest, pages };
}
export function validatePages(root, articles, pages) {
  const allowed = new Set(articles.map((a) => a.url));
  for (const article of articles) {
    const page = pages.get(article.url);
    for (const match of page.html.matchAll(/<(a|img)\b[^>]*?\b(href|src)="([^"]*)"[^>]*>/g)) {
      const [tag, kind, , raw] = match;
      const target = raw.replaceAll('&amp;', '&');
      if (kind === 'img' && (!/\balt="[^"]+"/.test(tag) || /^https?:|^\/\//i.test(target))) throw new Error(`Image needs local source and alt: ${article.id}`);
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('//')) {
        if (!target.startsWith('https://')) throw new Error(`Unsafe external URL: ${target}`);
        continue;
      }
      const url = new URL(target, 'https://guide.invalid' + article.url);
      const pathname = decodeURIComponent(url.pathname);
      if (kind === 'img') {
        if (!existsSync(localFile(path.join(root, 'src', 'public'), pathname.slice(1)))) throw new Error(`Missing image: ${pathname}`);
        continue;
      }
      const destination = pathname.endsWith('/') || pathname.endsWith('.html') ? pathname : pathname + '.html';
      if (!allowed.has(destination)) throw new Error(`Link reaches unavailable article: ${article.id} -> ${target}`);
      if (url.hash) {
        const id = decodeURIComponent(url.hash.slice(1));
        const ids = [...pages.get(destination).html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
        if (!ids.includes(id)) throw new Error(`Missing anchor: ${article.id} -> ${target}`);
      }
    }
  }
}
