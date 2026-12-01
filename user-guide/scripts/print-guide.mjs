import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { guideRoot, repoRoot, readGuide, articlesInReadingOrder, localFile, digest } from './guide-lib.mjs';

// Pinned OFL font, 17.8 MB in the ignored build cache; no font package enters the app.
const fontRevision = '5026800714d07231937d92eb4cceabf06e05d74e';
const fontBase = `https://raw.githubusercontent.com/google/fonts/${fontRevision}/ofl/notosanssc/`;
const fontInputs = [
  { name: 'NotoSansSC.ttf', remote: 'NotoSansSC%5Bwght%5D.ttf', sha256: 'a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da' },
  { name: 'OFL.txt', remote: 'OFL.txt', sha256: '1c05c68c34f9708415aada51f17e1b0092d2cea709bf4a94cd38114f9e73d7d9' },
];
const escape = (value) => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export function printArticle(article, html, articles) {
  const routes = new Map(articles.flatMap((a) => [[a.url, a], ...(a.url.endsWith('/') ? [[a.url + 'index.html', a]] : [])]));
  return html
    .replace(/\sid="([^"]+)"/g, (_all, id) => ` id="${escape(article.id + '--' + id)}"`)
    .replace(/\s(aria-labelledby|aria-describedby)="([^"]+)"/g, (_all, key, ids) => ` ${key}="${escape(ids.split(/\s+/).map((id) => article.id + '--' + id).join(' '))}"`)
    .replace(/\shref="([^"]*)"/g, (_all, href) => {
      const value = href.replaceAll('&amp;', '&');
      if (value.startsWith('https://')) return ` href="${escape(value)}"`;
      const url = new URL(value, 'https://guide.invalid' + article.url);
      if (url.origin !== 'https://guide.invalid') throw new Error(`Unsafe print link: ${value}`);
      const target = routes.get(decodeURIComponent(url.pathname));
      if (!target) throw new Error(`Print link reaches an excluded article: ${value}`);
      return ` href="#${escape(url.hash ? target.id + '--' + decodeURIComponent(url.hash.slice(1)) : 'article-' + target.id)}"`;
    });
}

async function loadFont(input) {
  const cache = path.join(guideRoot, '.vitepress/cache/pdf-fonts');
  const file = path.join(cache, input.name);
  if (!existsSync(file)) {
    const response = await fetch(fontBase + input.remote, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`Font download failed: ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (digest(bytes) !== input.sha256) throw new Error(`Font digest mismatch: ${input.name}`);
    mkdirSync(cache, { recursive: true });
    writeFileSync(file, bytes);
  }
  const bytes = readFileSync(file);
  if (digest(bytes) !== input.sha256) throw new Error(`Cached font digest mismatch: ${input.name}`);
  return bytes;
}

export async function buildPrint({ htmlOnly = false, release = false } = {}) {
  const { manifest, pages } = await readGuide();
  const articles = articlesInReadingOrder(manifest).filter((a) => !a.source.startsWith('en/'));
  const git = (...args) => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8' }).trim();
  const dirty = git('status', '--porcelain', '--untracked-files=all') !== '';
  if (release && dirty) throw new Error('Release PDF needs a clean checkout');
  const version = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8')).version;
  const [font, license] = await Promise.all(fontInputs.map(loadFont));
  const styles = ['src/styles/tokens.css', 'user-guide/.vitepress/theme/style.css', 'user-guide/.vitepress/theme/print.css'].map((file) => readFileSync(path.join(repoRoot, file), 'utf8')).join('\n');
  const toc = articles.map((a) => `<li><a href="#article-${a.id}">${escape(a.title)}</a></li>`).join('');
  const content = articles.map((a) => {
    const html = printArticle(a, pages.get(a.url).html, articles)
      .replace(/<h2\b[\s\S]*?(?=<h2\b|$)/g, '<section class="print-section">$&</section>')
      .replace(/<img\b([^>]*?)\bsrc="([^"]+)"/g, (_all, attrs, src) => {
      const relative = decodeURIComponent(new URL(src, 'https://guide.invalid' + a.url).pathname.slice(1));
      const image = localFile(path.join(guideRoot, 'src/public'), relative);
      const mime = { '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[path.extname(image)];
      if (!mime) throw new Error(`Unsupported print image: ${relative}`);
      return `<img${attrs}src="data:${mime};base64,${readFileSync(image).toString('base64')}"`;
    });
    return `<article class="vp-doc print-article" id="article-${a.id}">${html}</article>`;
  }).join('\n');
  const html = `<!doctype html><html lang="zh-CN" data-theme="light"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:; base-uri 'none'; form-action 'none'"><title>解语使用说明</title><style>@font-face{font-family:'Guide Noto';font-style:normal;font-weight:100 900;src:url(data:font/ttf;base64,${font.toString('base64')}) format('truetype')}\n${styles}</style><body><header class="print-meta">解语 / 中文使用说明<br>适用应用版本 ${escape(version)} · ${dirty ? '开发工作区预览，非正式发行手册' : '固定版本构建'}</header><nav class="print-toc" aria-label="文章目录"><strong>文章目录</strong><ol>${toc}</ol></nav><main>${content}</main></body></html>`;
  const output = path.join(guideRoot, '.vitepress/dist/print');
  rmSync(output, { recursive: true, force: true });
  mkdirSync(output, { recursive: true });
  const htmlFile = path.join(output, 'index.html');
  writeFileSync(htmlFile, html);
  writeFileSync(path.join(output, 'NotoSansSC-OFL.txt'), license);
  const info = {
    schema: 1, target: 'print', appVersion: version, sourceRevision: git('rev-parse', 'HEAD'), dirty,
    articles: articles.map((a) => ({ id: a.id, source: a.source, sha256: digest(pages.get(a.url).source) })),
    font: { source: fontBase, sha256: fontInputs[0].sha256, licenseSha256: fontInputs[1].sha256 },
    styleSha256: digest(styles), htmlSha256: digest(html),
    rootLockSha256: digest(readFileSync(path.join(repoRoot, 'package-lock.json'))),
    guideLockSha256: digest(readFileSync(path.join(guideRoot, 'package-lock.json'))),
  };
  if (!htmlOnly) {
    const { chromium } = await import('playwright'); // Existing root development dependency.
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 658, height: 930 } });
      await page.route('**/*', (route) => route.request().url() === pathToFileURL(htmlFile).href ? route.continue() : route.abort());
      await page.emulateMedia({ media: 'print', colorScheme: 'light' });
      await page.goto(pathToFileURL(htmlFile).href);
      await page.evaluate(() => document.fonts.ready);
      const checks = await page.evaluate(() => ({
        fontsLoaded: [...document.fonts].every((font) => font.status === 'loaded'),
        overflow: document.documentElement.scrollWidth > innerWidth,
        brokenLinks: [...document.querySelectorAll('a[href^="#"]')].filter((a) => !document.getElementById(decodeURIComponent(a.getAttribute('href').slice(1)))).map((a) => a.getAttribute('href')),
        brokenImages: [...document.images].filter((img) => !img.complete || img.naturalWidth === 0).length,
      }));
      if (!checks.fontsLoaded || checks.overflow || checks.brokenLinks.length || checks.brokenImages) throw new Error(`Print layout check failed: ${JSON.stringify(checks)}`);
      const pdf = await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true, tagged: true, outline: true, displayHeaderFooter: true,
        headerTemplate: '<span></span>', footerTemplate: '<div style="font:9px sans-serif;width:100%;text-align:right;padding-right:18mm"><span class="pageNumber"></span> / <span class="totalPages"></span></div>' });
      if (!pdf.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw new Error('Invalid PDF output');
      writeFileSync(path.join(output, 'jieyu-user-guide.pdf'), pdf);
      Object.assign(info, { pdfSha256: digest(pdf), pdfBytes: pdf.length, renderer: browser.version(), checks });
    } finally { await browser.close(); }
  }
  writeFileSync(path.join(output, 'build-info.json'), JSON.stringify(info, null, 2) + '\n');
  console.log(`Print guide: ${articles.length} Chinese articles; ${htmlOnly ? 'HTML only' : info.pdfBytes + ' PDF bytes'}; ${output}`);
  return output;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await buildPrint({ htmlOnly: process.argv.includes('--html-only'), release: process.argv.includes('--release') });
}
