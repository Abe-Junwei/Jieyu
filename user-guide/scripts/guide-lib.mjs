import { groupUpdateBatches, updateKindLabels } from '../.vitepress/theme/guideUpdateData.mjs';
import { readGuideUpdates } from './guide-updates.mjs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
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
  const lines = source.replace(/\r\n?/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '').split('\n').map((l) => l.trim()).filter(Boolean);
  return /^# /.test(lines[0] ?? '') && /^::: info (适用范围|Scope)$/.test(lines[1] ?? '');
}
export function pagePath(source) {
  return '/' + source.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '.html');
}
export function selectedArticles(manifest, preview = false) {
  return manifest.articles.filter((article) => preview || article.state !== 'draft');
}

const NAV_FIELDS = new Set(['id', 'label', 'articles']);

/** Explicit task groups. Drafts and the English placeholder stay out of the desktop sidebar. */
export function validateNavigation(manifest) {
  if (manifest.navigation === undefined) return;
  if (!Array.isArray(manifest.navigation) || manifest.navigation.length === 0) {
    throw new Error('Navigation must list task groups');
  }
  const articles = new Map(manifest.articles.map((article) => [article.id, article]));
  const seen = new Set();
  const groupIds = new Set();
  for (const group of manifest.navigation) {
    if (!group || typeof group !== 'object' || Array.isArray(group)) throw new Error('Invalid navigation group');
    for (const field of Object.keys(group)) {
      if (!NAV_FIELDS.has(field)) throw new Error(`Unknown navigation field "${field}"`);
    }
    if (typeof group.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(group.id) || groupIds.has(group.id)) {
      throw new Error(`Duplicate/invalid navigation group: ${group.id}`);
    }
    groupIds.add(group.id);
    if (typeof group.label !== 'string' || !group.label.trim()) throw new Error(`Navigation group needs a label: ${group.id}`);
    if (!Array.isArray(group.articles) || group.articles.length === 0) throw new Error(`Navigation group needs articles: ${group.id}`);
    for (const id of group.articles) {
      if (typeof id !== 'string' || seen.has(id)) throw new Error(`Duplicate/invalid navigation article: ${id}`);
      const article = articles.get(id);
      if (!article) throw new Error(`Navigation points at an unknown article: ${id}`);
      if (article.state === 'draft') throw new Error(`Navigation includes a draft article: ${id}`);
      if (article.source.startsWith('en/')) throw new Error(`Navigation includes an English placeholder: ${id}`);
      seen.add(id);
    }
  }
  for (const article of manifest.articles) {
    if (article.state === 'draft' || article.source.startsWith('en/')) continue;
    if (!seen.has(article.id)) throw new Error(`Shipped article missing from navigation: ${article.id}`);
  }
}

/** Sidebar and print follow navigation, then any selected article the groups do not name. */
export function articlesInReadingOrder(manifest, preview = false) {
  validateNavigation(manifest);
  const selected = selectedArticles(manifest, preview);
  if (!manifest.navigation) return selected;
  const byId = new Map(selected.map((article) => [article.id, article]));
  const ordered = [];
  const seen = new Set();
  for (const group of manifest.navigation) {
    for (const id of group.articles) {
      const article = byId.get(id);
      if (!article) continue;
      ordered.push(article);
      seen.add(article.id);
    }
  }
  for (const article of selected) if (!seen.has(article.id)) ordered.push(article);
  return ordered;
}

export function navigationSidebar(manifest, preview = false) {
  validateNavigation(manifest);
  if (!manifest.navigation) return null;
  const byId = new Map(articlesInReadingOrder(manifest, preview).map((article) => [article.id, article]));
  return manifest.navigation
    .map((group) => ({
      id: group.id,
      label: group.label,
      articles: group.articles.map((id) => byId.get(id)).filter(Boolean),
    }))
    .filter((group) => group.articles.length > 0);
}

const ARTICLE_FIELDS = new Set(['id', 'source', 'state', 'scenarios', 'dictKeys']);

/** Keys declared in the product DICT_KEYS list (repo root, not the guide package). */
export function loadProductDictKeys(productRoot = repoRoot) {
  const source = readFileSync(path.join(productRoot, 'src/i18n/dictKeys.ts'), 'utf8');
  const block = source.match(/export const DICT_KEYS\s*=\s*\[([\s\S]*?)\];/);
  if (!block) throw new Error('DICT_KEYS list not found');
  return new Set([...block[1].matchAll(/'([^']+)'/g)].map((match) => match[1]));
}

function validateArticleDictKeys(article, productKeys) {
  for (const field of Object.keys(article)) {
    if (!ARTICLE_FIELDS.has(field)) throw new Error(`Unknown article field "${field}": ${article.id}`);
  }
  if (article.state === 'draft') {
    if (article.dictKeys !== undefined && !Array.isArray(article.dictKeys)) {
      throw new Error(`dictKeys must be an array: ${article.id}`);
    }
    return;
  }
  if (!Array.isArray(article.dictKeys)) throw new Error(`Non-draft article requires dictKeys: ${article.id}`);
  for (const key of article.dictKeys) {
    if (typeof key !== 'string' || !productKeys.has(key)) throw new Error(`Unknown dictKey "${key}": ${article.id}`);
  }
}

export const SCREENSHOT_BUDGET = {
  maxBytesPerImage: 500 * 1024,
  maxBytesTotal: 10 * 1024 * 1024,
};

const SCREENSHOT_FIELDS = new Set([
  'imageId',
  'articleId',
  'scenarioId',
  'file',
  'captureRevision',
  'locale',
  'theme',
  'viewport',
  'clip',
  'sha256',
  'reviewNote',
  'bytes',
]);

function gitCommitExists(revision) {
  try {
    execFileSync('git', ['cat-file', '-e', `${revision}^{commit}`], {
      cwd: repoRoot,
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

/** Formal teaching images (ADR-0145). Missing only allowed for throwaway fixture roots. */
export function validateScreenshotsManifest(root, guideManifest) {
  const file = path.join(root, 'screenshots.manifest.json');
  if (!existsSync(file)) {
    if (root === guideRoot) throw new Error('Missing screenshots.manifest.json');
    return { schema: 1, images: [] };
  }
  const shots = JSON.parse(readFileSync(file, 'utf8'));
  if (shots.schema !== 1 || !Array.isArray(shots.images)) throw new Error('Invalid screenshots.manifest.json');
  const articles = new Map(guideManifest.articles.map((article) => [article.id, article]));
  const scenarios = new Map(guideManifest.scenarios.map((scene) => [scene.id, scene]));
  const imageDir = path.join(root, 'src', 'public', 'images');
  const registeredFiles = new Set();
  const ids = new Set();
  let totalBytes = 0;
  for (const image of shots.images) {
    for (const field of Object.keys(image)) {
      if (!SCREENSHOT_FIELDS.has(field)) throw new Error(`Unknown screenshot field "${field}": ${image.imageId ?? '?'}`);
    }
    if (!/^[a-z][a-z0-9-]*$/.test(image.imageId ?? '') || ids.has(image.imageId)) {
      throw new Error(`Duplicate/invalid screenshot imageId: ${image.imageId}`);
    }
    ids.add(image.imageId);
    const article = articles.get(image.articleId);
    if (!article || article.state === 'draft') throw new Error(`Screenshot article unavailable: ${image.imageId}`);
    if (!image.scenarioId || !scenarios.has(image.scenarioId) || !(article.scenarios ?? []).includes(image.scenarioId)) {
      throw new Error(`Screenshot scenario invalid: ${image.imageId}`);
    }
    if (typeof image.file !== 'string' || image.file.includes('..') || !image.file.startsWith('images/') || !/\.png$/i.test(image.file)) {
      throw new Error(`Screenshot file path invalid: ${image.imageId}`);
    }
    if (typeof image.captureRevision !== 'string' || !/^[0-9a-f]{7,40}$/i.test(image.captureRevision)) {
      throw new Error(`Screenshot captureRevision invalid: ${image.imageId}`);
    }
    if (!gitCommitExists(image.captureRevision)) {
      throw new Error(`Screenshot captureRevision is not a git commit: ${image.imageId}`);
    }
    if (typeof image.locale !== 'string' || typeof image.theme !== 'string' || !image.theme) {
      throw new Error(`Screenshot locale/theme required: ${image.imageId}`);
    }
    if (!image.viewport || typeof image.viewport.width !== 'number' || typeof image.viewport.height !== 'number') {
      throw new Error(`Screenshot viewport required: ${image.imageId}`);
    }
    if (typeof image.sha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(image.sha256)) {
      throw new Error(`Screenshot sha256 invalid: ${image.imageId}`);
    }
    if (typeof image.reviewNote !== 'string' || !image.reviewNote.trim()) {
      throw new Error(`Screenshot reviewNote required: ${image.imageId}`);
    }
    const absolute = localFile(path.join(root, 'src', 'public'), image.file);
    if (!existsSync(absolute)) throw new Error(`Missing screenshot file: ${image.file}`);
    const bytes = readFileSync(absolute);
    if (digest(bytes) !== image.sha256.toLowerCase()) throw new Error(`Screenshot sha256 mismatch: ${image.imageId}`);
    if (bytes.length > SCREENSHOT_BUDGET.maxBytesPerImage) {
      throw new Error(`Screenshot exceeds per-image budget: ${image.imageId}`);
    }
    totalBytes += bytes.length;
    registeredFiles.add(image.file);
  }
  if (totalBytes > SCREENSHOT_BUDGET.maxBytesTotal) throw new Error('Formal screenshots exceed total size budget');
  if (existsSync(imageDir)) {
    for (const absolute of filesBelow(imageDir)) {
      const relative = path.relative(path.join(root, 'src', 'public'), absolute).replaceAll(path.sep, '/');
      if (relative.endsWith('.gitkeep')) continue;
      if (!/\.png$/i.test(relative)) throw new Error(`Only PNG teaching images allowed under images/: ${relative}`);
      if (!registeredFiles.has(relative)) throw new Error(`Unregistered formal image: ${relative}`);
    }
  }
  return shots;
}

/** Same bytes VitePress staging uses for build-info.contentDigest. */
export function guideContentDigest(root, articles, pages) {
  const parts = [];
  const updatesFile = path.join(root, 'updates.json');
  if (existsSync(updatesFile)) parts.push('updates\0' + readFileSync(updatesFile, 'utf8'));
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
  const productRoot = path.resolve(root, '..');
  const productKeys = loadProductDictKeys(existsSync(path.join(productRoot, 'src/i18n/dictKeys.ts')) ? productRoot : repoRoot);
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
    validateArticleDictKeys(article, productKeys);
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
  validateNavigation(manifest);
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
  const screenshots = validateScreenshotsManifest(root, manifest);
  validatePages(root, selectedArticles(manifest), pages, screenshots);
  if (root === guideRoot && !existsSync(path.join(root, 'updates.json'))) throw new Error('Missing updates.json');
  const updates = readGuideUpdates(root, pages);
  // Print/search consume the same catalog; they do not execute Vue components.
  for (const articleId of ['updates', 'update-history']) {
    const page = [...pages.values()].find((p) => p.article.id === articleId);
    if (!page) continue;
    const selected = articleId === 'updates' ? updates.batches.slice(0, 1) : updates.batches;
    const body = groupUpdateBatches(selected).map((batch) => `## ${batch.version} · 开发更新\n\n${batch.date}\n\n` + batch.changes.map((c) => `### ${updateKindLabels[c.kind]} · ${c.title} {#${c.id}}\n\n${c.summary}\n\n[查看操作说明](${c.url})`).join('\n\n')).join('\n\n') || '暂无已确认的更新。';
    page.html = renderer.render(page.source.replace('<GuideUpdates />', body), { path: page.article.source, relativePath: page.article.source });
  }

  return { manifest, pages, screenshots, updates };
}
export function validatePages(root, articles, pages, screenshots = { images: [] }) {
  const allowed = new Set(articles.map((a) => a.url));
  const registeredImages = new Set((screenshots.images ?? []).map((image) => image.file));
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
        const relative = pathname.replace(/^\//, '');
        if (!relative.startsWith('images/') || !/\.png$/i.test(relative)) {
          throw new Error(`Image must be a registered formal PNG under images/: ${article.id} -> ${target}`);
        }
        if (!registeredImages.has(relative)) throw new Error(`Unregistered formal image reference: ${article.id} -> ${target}`);
        if (!existsSync(localFile(path.join(root, 'src', 'public'), relative))) throw new Error(`Missing image: ${pathname}`);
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
