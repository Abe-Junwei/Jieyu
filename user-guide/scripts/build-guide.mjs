import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { build } from 'vitepress';
import { guideRoot, repoRoot, readGuide, articlesInReadingOrder, filesBelow, digest, guideContentDigest } from './guide-lib.mjs';
import { rebuildGuideSearchIndexes } from './rebuild-guide-search.mjs';

const target = process.argv[2] ?? 'web';
if (!['web', 'desktop'].includes(target)) throw new Error(`Unknown guide build target: ${target}`);
const { manifest, pages, updates } = await readGuide();
const articles = articlesInReadingOrder(manifest);
const stage = path.join(guideRoot, '.vitepress/staged', target);
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
for (const article of articles) {
  const destination = path.join(stage, article.source);
  mkdirSync(path.dirname(destination), { recursive: true });
  cpSync(path.join(guideRoot, 'src', article.source), destination);
}
// Only referenced images are copied; draft pages and unrelated public assets never ship.
for (const article of articles) {
  for (const match of pages.get(article.url).html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)) {
    const relative = decodeURIComponent(new URL(match[1], 'https://guide.invalid' + article.url).pathname.slice(1));
    const destination = path.join(stage, 'public', relative);
    mkdirSync(path.dirname(destination), { recursive: true });
    cpSync(path.join(guideRoot, 'src/public', relative), destination);
  }
}
const version = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8')).version;
const git = (...args) => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8' }).trim();
const dirty = git('status', '--porcelain', '--untracked-files=all') !== '';
if (process.argv.includes('--release') && dirty) throw new Error('Release guide needs a clean checkout');
const contentDigest = guideContentDigest(guideRoot, articles, pages);
process.env.JIEYU_GUIDE_TARGET = target;
await build(guideRoot);
const output = path.join(guideRoot, '.vitepress/dist', target);
writeFileSync(path.join(output, 'updates.json'), JSON.stringify(updates, null, 2) + '\n');
const topics = Object.fromEntries(articles.map((a) => [a.id, a.url]));
for (const [topic, target] of Object.entries(manifest.topics ?? {})) {
  const [articleId, anchor] = target.split('#');
  const article = articles.find((a) => a.id === articleId);
  if (!article) throw new Error(`Help topic ${topic} points at an article that does not ship`);
  topics[topic] = `${article.url}#${anchor}`;
}
writeFileSync(path.join(output, 'help-topics.json'), JSON.stringify(topics, null, 2) + '\n');
const inlineScripts = {};
for (const file of filesBelow(output).filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(file, 'utf8');
  inlineScripts['/' + path.relative(output, file).replaceAll(path.sep, '/')] = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]
    .filter((m) => !/\bsrc=/.test(m[1])).map((m) => `'sha256-${Buffer.from(digest(m[2]), 'hex').toString('base64')}'`);
}
writeFileSync(path.join(output, 'script-hashes.json'), JSON.stringify(inlineScripts, null, 2) + '\n');
writeFileSync(path.join(output, 'build-info.json'), JSON.stringify({
  schema: 1, target, appVersion: version, sourceRevision: git('rev-parse', 'HEAD'), dirty,
  contentDigest, lockDigest: digest(readFileSync(path.join(guideRoot, 'package-lock.json'))),
  articles: articles.map((a) => a.id)
}, null, 2) + '\n');
const search = await rebuildGuideSearchIndexes(output, target === 'web' ? '/Jieyu/' : '/');
console.log(`Guide ${target}: ${articles.length} articles, ${filesBelow(output).length} files, search docs ${search.documents}; ${dirty ? 'development working tree' : 'clean revision'}`);
