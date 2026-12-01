import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import MiniSearch from 'minisearch';
import { tokenizeGuideSearch } from '../.vitepress/theme/guideSearchTokenize.mjs';
import { readGuide, articlesInReadingOrder } from './guide-lib.mjs';

const headingRegex = /<h(\d*)\b[^>]*>([\s\S]*?)<\/h\1>/gi;
const headingAnchorRegex = /<a\b[^>]*\bhref="#([^"]+)"[^>]*>[\s\S]*?<\/a>/i;

function clearHtmlTags(value) {
  return value.replace(/<[^>]+>/g, '');
}

function searchableText(content) {
  return clearHtmlTags(content)
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Index only Markdown-rendered article HTML (no sidebar / chrome). */
export function* sectionsFromArticleHtml(html) {
  const parts = html.split(headingRegex);
  parts.shift();
  let parentTitles = [];
  for (let i = 0; i < parts.length; i += 3) {
    const level = Number.parseInt(parts[i] ?? '1', 10) - 1;
    const heading = parts[i + 1] ?? '';
    const content = parts[i + 2] ?? '';
    const anchorMatch = headingAnchorRegex.exec(heading);
    const title = clearHtmlTags(heading.replace(headingAnchorRegex, '')).trim();
    const anchor = anchorMatch?.[1] ?? '';
    if (!title) continue;
    const titles = parentTitles.slice(0, level);
    titles[level] = title;
    const cleaned = titles.filter(Boolean);
    yield {
      anchor,
      titles: cleaned,
      text: searchableText(content),
      title: cleaned.at(-1) ?? title,
    };
    if (level === 0) parentTitles = [title];
    else parentTitles[level] = title;
  }
}

// The rewrite replaces VitePress-generated chunks; re-verify the chunk shape and search client before bumping.
export const VERIFIED_VITEPRESS = '1.6.4';
const VERIFIED_MINISEARCH_MAJOR = '7';

/** Refuse to overwrite chunks whose producer or shape differs from the verified VitePress build. */
export function assertSearchIndexCompatible({ vitepress, vitepressMinisearch, minisearch, chunk }) {
  if (vitepress !== VERIFIED_VITEPRESS)
    throw new Error(`Search index rewrite was verified with VitePress ${VERIFIED_VITEPRESS}, found ${vitepress}; re-verify before building.`);
  const major = (range) => /\d+/.exec(range)?.[0];
  if (major(vitepressMinisearch) !== VERIFIED_MINISEARCH_MAJOR || major(minisearch) !== VERIFIED_MINISEARCH_MAJOR)
    throw new Error(`MiniSearch major mismatch (VitePress ${vitepressMinisearch}, guide ${minisearch}); re-verify the search index rewrite.`);
  const generated = /^const (\w+)='\{"documentCount":/.exec(chunk);
  if (!generated || !new RegExp(`export\\s*\\{\\s*${generated[1]} as default\\s*\\}`).test(chunk)) throw new Error('Unexpected local search index chunk format; re-verify the search index rewrite.');
}

function installedVersions() {
  const modules = fileURLToPath(new URL('../node_modules/', import.meta.url));
  const read = (name) => JSON.parse(readFileSync(path.join(modules, name, 'package.json'), 'utf8'));
  const vitepress = read('vitepress');
  return {
    vitepress: vitepress.version,
    vitepressMinisearch: vitepress.dependencies?.minisearch ?? '',
    minisearch: read('minisearch').version,
  };
}

function emptyIndex() {
  return new MiniSearch({
    fields: ['title', 'titles', 'text'],
    storeFields: ['title', 'titles'],
    tokenize: tokenizeGuideSearch,
  });
}

function fileIdForArticle(base, articleUrl) {
  if (base === '/') return articleUrl;
  const prefix = base.endsWith('/') ? base.slice(0, -1) : base;
  return prefix + articleUrl;
}

/** Rebuild MiniSearch locale chunks from article Markdown HTML only. */
export async function rebuildGuideSearchIndexes(output, base = '/') {
  const assets = path.join(output, 'assets', 'chunks');
  const indexFiles = readdirSync(assets).filter((name) => name.startsWith('@localSearchIndex') && name.endsWith('.js'));
  if (!indexFiles.length) throw new Error(`No local search index chunks under ${assets}`);
  const versions = installedVersions();
  for (const name of indexFiles) assertSearchIndexCompatible({ ...versions, chunk: readFileSync(path.join(assets, name), 'utf8') });

  const { manifest, pages } = await readGuide();
  const articles = articlesInReadingOrder(manifest).filter((article) => !article.source.startsWith('en/'));
  const rootIndex = emptyIndex();
  for (const article of articles) {
    const page = pages.get(article.url);
    if (!page) throw new Error(`Missing rendered article for search: ${article.id}`);
    const fileId = fileIdForArticle(base, article.url);
    for (const section of sectionsFromArticleHtml(page.html)) {
      const id = section.anchor ? `${fileId}#${section.anchor}` : fileId;
      rootIndex.add({
        id,
        text: section.text,
        title: section.title,
        titles: section.titles.slice(0, -1),
      });
    }
  }

  for (const name of indexFiles) {
    const index = name.includes('Indexen') ? emptyIndex() : rootIndex;
    writeFileSync(path.join(assets, name), `export default ${JSON.stringify(JSON.stringify(index))}\n`);
  }
  return { documents: rootIndex.documentCount, files: indexFiles.length };
}
