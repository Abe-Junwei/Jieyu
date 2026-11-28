import { test } from 'node:test';
import assert from 'node:assert/strict';
import MiniSearch from 'minisearch';
import { tokenizeGuideSearch } from '../.vitepress/theme/guideSearchTokenize.mjs';
import { VERIFIED_VITEPRESS, assertSearchIndexCompatible, sectionsFromArticleHtml } from './rebuild-guide-search.mjs';

test('guide search tokenize keeps mid-phrase Chinese terms searchable', () => {
  const recovery = tokenizeGuideSearch('恢复');
  assert.ok(recovery.includes('恢') && recovery.includes('复'));
  assert.ok(tokenizeGuideSearch('句段').includes('句'));
  assert.ok(tokenizeGuideSearch('保存正文与恢复草稿').includes('恢'));
  const index = new MiniSearch({
    fields: ['title', 'text'],
    storeFields: ['title'],
    tokenize: tokenizeGuideSearch,
  });
  index.add({ id: '1', title: '保存正文与恢复草稿', text: '关闭窗口后仍可按句段核对。' });
  assert.ok(index.search('恢复').some((hit) => hit.id === '1'));
  assert.ok(index.search('句段').some((hit) => hit.id === '1'));
  assert.ok(index.search('关闭').some((hit) => hit.id === '1'));
});

test('article HTML sections ignore sidebar chrome titles', () => {
  const articleHtml = [
    '<h1 id="save"><a href="#save"></a>保存正文与恢复草稿</h1>',
    '<p>关闭窗口后仍可按句段核对恢复路径。</p>',
    '<h2 id="draft"><a href="#draft"></a>草稿</h2>',
    '<p>句段编辑可恢复。</p>',
  ].join('');
  const sections = [...sectionsFromArticleHtml(articleHtml)];
  const titles = sections.map((section) => section.title);
  assert.ok(titles.includes('保存正文与恢复草稿'));
  assert.ok(titles.includes('草稿'));
  assert.ok(!titles.includes('开始使用'));
  assert.ok(sections.some((section) => section.text.includes('恢复')));

  const chromeHtml = [
    '<aside class="VPSidebar"><nav><h2>开始使用</h2><a href="/getting-started.html">快速开始</a></nav></aside>',
    `<main><div class="vp-doc">${articleHtml}</div></main>`,
  ].join('');
  // Rebuild must feed Markdown article HTML only; full page chrome still contains sidebar headings.
  assert.ok([...sectionsFromArticleHtml(chromeHtml)].some((section) => section.title === '开始使用'));
  assert.ok(![...sectionsFromArticleHtml(articleHtml)].some((section) => section.title === '开始使用'));
});

test('search index rewrite refuses unverified VitePress, MiniSearch or chunk format', () => {
  const ok = { vitepress: VERIFIED_VITEPRESS, vitepressMinisearch: '^7.1.1', minisearch: '7.2.0', chunk: `const t='{"documentCount":1}';export{t as default};` };
  assert.doesNotThrow(() => assertSearchIndexCompatible(ok));
  assert.throws(() => assertSearchIndexCompatible({ ...ok, vitepress: '1.6.5' }), /VitePress/);
  assert.throws(() => assertSearchIndexCompatible({ ...ok, minisearch: '8.0.0' }), /MiniSearch/);
  assert.throws(() => assertSearchIndexCompatible({ ...ok, chunk: 'export default "{}"' }), /chunk format/);
});
