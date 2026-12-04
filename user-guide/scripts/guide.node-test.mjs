import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  readGuide,
  hasScopeNotice,
  localFile,
  selectedArticles,
  validatePages,
  guideContentDigest,
  validateScreenshotsManifest,
  digest,
} from './guide-lib.mjs';

const SCOPE = '\n::: info 适用范围\n测试。\n:::\n';

test('guide content digest changes when a shipped article changes', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'jieyu-guide-digest-'));
  try {
    mkdirSync(path.join(root, 'src'));
    const manifest = { schema: 1, articles: [{ id: 'home', source: 'index.md', state: 'boundary', scenarios: [], dictKeys: [] }], scenarios: [] };
    writeFileSync(path.join(root, 'guide.json'), JSON.stringify(manifest));
    writeFileSync(path.join(root, 'src/index.md'), '---\ntitle: Home\n---\n# Home\n' + SCOPE + '\n正文。\n');
    const first = await readGuide(root);
    const before = guideContentDigest(root, selectedArticles(first.manifest), first.pages);
    writeFileSync(path.join(root, 'src/index.md'), '---\ntitle: Home\n---\n# Home\n' + SCOPE + '\n正文变更。\n');
    const second = await readGuide(root);
    const after = guideContentDigest(root, selectedArticles(second.manifest), second.pages);
    assert.notEqual(before, after);
    writeFileSync(path.join(root, 'src/index.md'), '---\ntitle: Home\n---\n# Home\n' + SCOPE + '\n正文。\n');
    const again = await readGuide(root);
    assert.equal(before, guideContentDigest(root, selectedArticles(again.manifest), again.pages));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('only classified available articles with valid links and scenarios can ship', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'jieyu-guide-check-'));
  try {
    mkdirSync(path.join(root, 'src'));
    const manifest = { schema: 1, articles: [{ id: 'home', source: 'index.md', state: 'boundary', scenarios: [], dictKeys: [] }], scenarios: [] };
    const save = () => writeFileSync(path.join(root, 'guide.json'), JSON.stringify(manifest));
    writeFileSync(path.join(root, 'src/index.md'), '---\ntitle: Test\n---\n# Test\n' + SCOPE + '\n## Saved {#saved}\n\n[Saved](#saved)\n\n::: warning\nKeep input.\n:::');
    save();
    const initial = await readGuide(root);
    assert.equal(initial.manifest.articles.length, 1);
    assert.match(initial.pages.get('/').html, /custom-block-title[^>]*>注意/);
    writeFileSync(path.join(root, 'src/index.md'), '---\ntitle: Test\n---\n# Test\n\n正文。');
    await assert.rejects(readGuide(root), /scope notice/);
    writeFileSync(path.join(root, 'src/index.md'), '---\ntitle: Test\n---\n# Test\n' + SCOPE + '[Missing](#missing)');
    await assert.rejects(readGuide(root), /Missing anchor/);
    writeFileSync(path.join(root, 'src/index.md'), '---\ntitle: Test\n---\n# Test\n' + SCOPE + '[Draft](./draft.md)');
    writeFileSync(path.join(root, 'src/draft.md'), '---\ntitle: Draft\n---\n# Draft');
    manifest.articles.push({ id: 'draft', source: 'draft.md', state: 'draft', scenarios: [] }); save();
    await assert.rejects(readGuide(root), /unavailable article/);
    manifest.articles[0].state = 'invented'; save();
    await assert.rejects(readGuide(root), /Unknown article state/);
    assert.equal(selectedArticles(manifest).some((a) => a.id === 'draft'), false);
    assert.throws(() => localFile(root, '../secret'), /escapes root/);
    assert.throws(() => localFile(root, '..\\secret'), /Invalid local path/);
    assert.throws(() => validatePages(root, [{ id: 'home', url: '/' }], new Map([['/', { html: '<img src="https://example.com/secret.png" alt="example">' }]])), /local source/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('non-draft articles require valid dictKeys and reject unknown fields', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'jieyu-guide-dictkeys-'));
  try {
    mkdirSync(path.join(root, 'src'));
    const manifest = {
      schema: 1,
      articles: [{ id: 'home', source: 'index.md', state: 'boundary', scenarios: [] }],
      scenarios: [],
    };
    const save = () => writeFileSync(path.join(root, 'guide.json'), JSON.stringify(manifest));
    writeFileSync(path.join(root, 'src/index.md'), '---\ntitle: Home\n---\n# Home\n' + SCOPE + '\n正文。\n');
    save();
    await assert.rejects(readGuide(root), /requires dictKeys/);
    manifest.articles[0].dictKeys = ['not.a.real.key'];
    save();
    await assert.rejects(readGuide(root), /Unknown dictKey/);
    manifest.articles[0].dictKeys = ['app.help.open'];
    manifest.articles[0].typoField = true;
    save();
    await assert.rejects(readGuide(root), /Unknown article field/);
    delete manifest.articles[0].typoField;
    save();
    assert.ok(await readGuide(root));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});


test('print links and repeated headings point to distinct article-local destinations', async () => {
  const { printArticle } = await import('./print-guide.mjs');
  const articles = [{ id: 'home', url: '/' }, { id: 'save', url: '/save.html' }];
  const html = '<h2 id="same">Saved</h2><a href="#same">Here</a><a href="./save.html#same">Other</a><a href="https://example.com/">Web</a>';
  const result = printArticle(articles[0], html, articles);
  assert.match(result, /id="home--same"/);
  assert.match(result, /href="#home--same"/);
  assert.match(result, /href="#save--same"/);
  assert.match(result, /href="https:\/\/example.com\/"/);
  assert.match(printArticle(articles[1], '<h2 id="same">Saved</h2><a href="./index.html">Home</a>', articles), /href="#article-home"/);
  assert.throws(() => printArticle(articles[0], '<a href="./draft.html">Draft</a>', articles), /excluded article/);
  assert.throws(() => printArticle(articles[0], '<a href="javascript:alert(1)">Bad</a>', articles), /Unsafe print link/);
});

test('boundary articles must open with a scope notice', () => {
  for (const newline of ['\n', '\r\n', '\r']) {
    assert.equal(hasScopeNotice('---\ntitle: A\n---\n\n# A\n\n::: info 适用范围\n仅入口。\n:::\n'.replaceAll('\n', newline)), true);
    assert.equal(hasScopeNotice('# A\n\n正文。\n\n::: info 适用范围\n晚了。\n:::\n'.replaceAll('\n', newline)), false);
    assert.equal(hasScopeNotice('# A\n\n::: warning 适用范围\n类型不对。\n:::\n'.replaceAll('\n', newline)), false);
  }
});

test('screenshots manifest rejects bad links, missing commits, and unregistered png', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'jieyu-guide-shots-'));
  const captureRevision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  try {
    mkdirSync(path.join(root, 'src/public/images'), { recursive: true });
    const guideManifest = {
      articles: [{ id: 'home', source: 'index.md', state: 'boundary', scenarios: ['demo'] }],
      scenarios: [{ id: 'demo', testFile: 't.ts', testTitle: 'demo', sourcePaths: ['a.ts'] }],
    };
    writeFileSync(path.join(root, 'screenshots.manifest.json'), JSON.stringify({ schema: 1, images: [] }));
    assert.equal(validateScreenshotsManifest(root, guideManifest).images.length, 0);
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    writeFileSync(path.join(root, 'src/public/images/orphan.png'), png);
    assert.throws(() => validateScreenshotsManifest(root, guideManifest), /Unregistered formal image/);
    const entry = {
      imageId: 'demo-shot',
      articleId: 'home',
      scenarioId: 'demo',
      file: 'images/orphan.png',
      captureRevision,
      locale: 'zh-CN',
      theme: 'light',
      viewport: { width: 1440, height: 960 },
      sha256: digest(png),
      reviewNote: 'fixture',
    };
    writeFileSync(path.join(root, 'screenshots.manifest.json'), JSON.stringify({ schema: 1, images: [entry] }));
    assert.equal(validateScreenshotsManifest(root, guideManifest).images.length, 1);
    writeFileSync(
      path.join(root, 'screenshots.manifest.json'),
      JSON.stringify({ schema: 1, images: [{ ...entry, captureRevision: 'abcdef1' }] }),
    );
    assert.throws(() => validateScreenshotsManifest(root, guideManifest), /not a git commit/);
    writeFileSync(
      path.join(root, 'screenshots.manifest.json'),
      JSON.stringify({ schema: 1, images: [{ ...entry, scenarioId: 'missing' }] }),
    );
    assert.throws(() => validateScreenshotsManifest(root, guideManifest), /Screenshot scenario invalid/);
    writeFileSync(path.join(root, 'src/public/loose.png'), png);
    assert.throws(
      () =>
        validatePages(
          root,
          [{ id: 'home', url: '/' }],
          new Map([['/', { html: '<img src="/loose.png" alt="loose">' }]]),
          { images: [] },
        ),
      /registered formal PNG/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('navigation order is explicit and drafts stay out of the desktop sidebar', async () => {
  const { validateNavigation, articlesInReadingOrder, navigationSidebar } = await import('./guide-lib.mjs');
  const home = { id: 'home', source: 'index.md', state: 'boundary', scenarios: [], dictKeys: [] };
  const later = { id: 'later', source: 'later.md', state: 'boundary', scenarios: [], dictKeys: [] };
  const draft = { id: 'draft', source: 'draft.md', state: 'draft', scenarios: [] };
  const manifest = {
    articles: [later, home, draft],
    navigation: [
      { id: 'start', label: '开始使用', articles: ['home', 'later'] },
    ],
  };
  assert.deepEqual(articlesInReadingOrder(manifest).map((article) => article.id), ['home', 'later']);
  assert.deepEqual(navigationSidebar(manifest, true)[0].articles.map((article) => article.id), ['home', 'later']);
  assert.throws(() => validateNavigation({ ...manifest, navigation: [{ id: 'start', label: '开始使用', articles: ['home', 'draft'] }] }), /draft article/);
  assert.throws(() => validateNavigation({ ...manifest, navigation: [{ id: 'start', label: '开始使用', articles: ['home'] }] }), /missing from navigation/);
  assert.throws(() => validateNavigation({ ...manifest, navigation: [{ id: 'start', label: '开始使用', articles: ['home', 'home'] }] }), /Duplicate\/invalid navigation article/);
});

test('help topics must point at an existing anchor in a non-draft article', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'jieyu-guide-topic-'));
  try {
    mkdirSync(path.join(root, 'src'));
    const manifest = { schema: 1, topics: { fix: 'home#fix' }, articles: [{ id: 'home', source: 'index.md', state: 'boundary', scenarios: [], dictKeys: [] }], scenarios: [] };
    const save = () => writeFileSync(path.join(root, 'guide.json'), JSON.stringify(manifest));
    writeFileSync(path.join(root, 'src/index.md'), '---\ntitle: T\n---\n# T\n' + SCOPE + '\n## Fix {#fix}\n');
    save();
    assert.ok(await readGuide(root));
    manifest.topics.fix = 'home#gone'; save();
    await assert.rejects(readGuide(root), /Invalid help topic/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
