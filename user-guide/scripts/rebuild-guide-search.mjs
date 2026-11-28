import { writeFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import MiniSearch from 'minisearch';
import { tokenizeGuideSearch } from '../.vitepress/theme/guideSearchTokenize.mjs';
import { readGuide, selectedArticles } from './guide-lib.mjs';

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

  const { manifest, pages } = await readGuide();
  const articles = selectedArticles(manifest).filter((article) => !article.source.startsWith('en/'));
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
