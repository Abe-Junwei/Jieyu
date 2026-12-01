import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { readGuide, guideRoot, repoRoot, filesBelow, articlesInReadingOrder, digest, guideContentDigest } from './guide-lib.mjs';

const { manifest, pages, updates } = await readGuide();
const target = process.argv[2];
if (target) {
  if (!['web', 'desktop'].includes(target)) throw new Error(`Unknown target: ${target}`);
  const root = path.join(guideRoot, '.vitepress/dist', target);
  const articles = articlesInReadingOrder(manifest);
  const allowed = new Set(articles.map((a) => a.source.replace(/\.md$/, '.html')));
  const files = filesBelow(root);
  if (!files.length) throw new Error(`Missing build: ${target}`);
  for (const article of articles) {
    const name = article.source.replace(/\.md$/, '.html');
    if (!existsSync(path.join(root, name))) throw new Error(`Missing built article: ${name}`);
  }
  for (const file of files.filter((f) => f.endsWith('.html'))) {
    const name = path.relative(root, file).replaceAll(path.sep, '/');
    if (name !== '404.html' && !allowed.has(name)) throw new Error(`Unapproved page shipped: ${name}`);
    const html = readFileSync(file, 'utf8');
    for (const match of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
      if (/^(https?:|\/\/|data:|jieyu-help:)/.test(match[1])) continue;
      const base = target === 'web' ? '/Jieyu/' : '/';
      const url = new URL(match[1], 'https://guide.invalid' + base + name);
      if (!url.pathname.startsWith(base)) throw new Error(`Asset escapes base: ${match[1]}`);
      const rel = decodeURIComponent(url.pathname.slice(base.length)).replace(/\/$/, '/index.html');
      if (!existsSync(path.join(root, rel || 'index.html'))) throw new Error(`Missing built resource: ${name} -> ${match[1]}`);
    }
  }
  const updatesPath = path.join(root, 'updates.json');
  if (!existsSync(updatesPath) || JSON.stringify(JSON.parse(readFileSync(updatesPath, 'utf8'))) !== JSON.stringify(updates)) {
    throw new Error('Built updates catalog does not match current guide sources; rebuild the target');
  }
  const infoPath = path.join(root, 'build-info.json');
  if (!existsSync(infoPath)) throw new Error(`Missing build-info.json for ${target}`);
  const info = JSON.parse(readFileSync(infoPath, 'utf8'));
  if (info.target !== target) throw new Error('Build target mismatch');
  const version = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8')).version;
  if (info.appVersion !== version) throw new Error(`build-info appVersion ${info.appVersion} != package.json ${version}`);
  const expectedArticles = articles.map((a) => a.id);
  if (JSON.stringify(info.articles ?? null) !== JSON.stringify(expectedArticles)) {
    throw new Error(`build-info articles out of date: expected ${expectedArticles.join(',')}`);
  }
  const contentDigest = guideContentDigest(guideRoot, articles, pages);
  if (info.contentDigest !== contentDigest) {
    throw new Error('build-info contentDigest does not match current guide sources; rebuild the target');
  }
  const lockDigest = digest(readFileSync(path.join(guideRoot, 'package-lock.json')));
  if (info.lockDigest !== lockDigest) throw new Error('build-info lockDigest does not match user-guide/package-lock.json');
  const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).trim();
  if (info.sourceRevision !== revision) {
    throw new Error(`build-info sourceRevision ${info.sourceRevision} != HEAD ${revision}; rebuild the target`);
  }
}
console.log(`Guide checked: ${manifest.articles.length} classified articles, ${manifest.scenarios.length} executable scenario(s)${target ? ', ' + target + ' build' : ''}`);
