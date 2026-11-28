import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const I18N_PATHS = new Set([
  'src/i18n/dictKeys.ts',
  'src/i18n/dictionaries/zh-CN.ts',
  'src/i18n/dictionaries/en-US.ts',
]);
const GLOBAL_STYLE_PATHS = new Set(['src/styles/tokens.css']);
const HELP_SHELL = /^(src\/(?:DesktopApp\.tsx|ai\/config\/featureFlags\.ts)|electron\/helpWindow\.ts)$/;
const PRODUCT_PATH = /^(src\/(?:pages|desktop|components|hooks\/desktop|db\/desktop|styles)\/|electron\/)/;

/** Strip line and block comments outside string literals. */
function stripOutsideComments(source) {
  let out = '';
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < source.length) {
        const cur = source[i];
        out += cur;
        i += 1;
        if (cur === '\\' && i < source.length) {
          out += source[i];
          i += 1;
          continue;
        }
        if (cur === quote) break;
      }
      continue;
    }
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < source.length && source[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i + 1 < source.length && !(source[i] === '*' && source[i + 1] === '/')) i += 1;
      i = Math.min(i + 2, source.length);
      out += ' ';
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

/** Compare dictionary values by string content, ignoring comments and + reflow. */
export function normalizeI18nValue(raw) {
  const cleaned = stripOutsideComments(String(raw ?? ''))
    .trim()
    .replace(/,\s*$/, '')
    .trim();
  if (!cleaned) return '';
  const parts = [];
  const token = /\s*('(?:\\.|[^'])*'|"(?:\\.|[^"])*"|`(?:\\.|[^`])*`)\s*(?:\+\s*)?/y;
  let index = 0;
  while (index < cleaned.length) {
    token.lastIndex = index;
    const match = token.exec(cleaned);
    if (!match || match.index !== index) return cleaned.replace(/\s+/g, ' ');
    const lit = match[1];
    const body = lit.slice(1, -1).replace(/\\([\\'"`nrt])/g, (_, ch) => {
      if (ch === 'n') return '\n';
      if (ch === 'r') return '\r';
      if (ch === 't') return '\t';
      return ch;
    });
    parts.push(body);
    index = token.lastIndex;
    if (!/\+\s*$/.test(match[0]) && index < cleaned.length) {
      // Trailing non-+ noise (e.g. as const) — fall back to collapsed text.
      if (cleaned.slice(index).trim()) return cleaned.replace(/\s+/g, ' ');
    }
  }
  return parts.join('');
}

/** Extract key → value (or presence) maps from dictKeys / dictionary modules. */
export function parseI18nKeyMap(source) {
  const map = new Map();
  if (!source || typeof source !== 'string') return map;
  if (/export const DICT_KEYS\s*=/.test(source)) {
    const block = source.match(/export const DICT_KEYS\s*=\s*\[([\s\S]*?)\];/);
    if (!block) throw new Error('DICT_KEYS list not found');
    for (const match of block[1].matchAll(/'([^']+)'/g)) map.set(match[1], '');
    return map;
  }
  const re = /'([a-z][\w.]*)'\s*:\s*/g;
  let match;
  while ((match = re.exec(source))) {
    const key = match[1];
    const start = re.lastIndex;
    const rest = source.slice(start);
    const next = rest.search(/\n\s*'[a-z][\w.]*'\s*:/);
    const chunk = next === -1 ? rest : rest.slice(0, next);
    map.set(key, normalizeI18nValue(chunk));
  }
  return map;
}

export function diffI18nKeys(beforeSource, afterSource) {
  const before = parseI18nKeyMap(beforeSource);
  const after = parseI18nKeyMap(afterSource);
  const changed = new Set();
  for (const [key, value] of after) {
    if (!before.has(key) || before.get(key) !== value) changed.add(key);
  }
  for (const key of before.keys()) {
    if (!after.has(key)) changed.add(key);
  }
  return changed;
}

function gitShow(root, base, file) {
  try {
    return execFileSync('git', ['show', `${base}:${file}`], { cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  } catch {
    return null;
  }
}

/** Resolve changed dict keys for i18n paths; never fans out on failure. */
export function resolveChangedDictKeys(root, files, { bases = [], readFile = readFileSync } = {}) {
  const i18nFiles = files.filter((file) => I18N_PATHS.has(file));
  if (!i18nFiles.length) return { keys: new Set(), failed: false, note: null, paths: [] };
  const keys = new Set();
  try {
    for (const file of i18nFiles) {
      if (!bases.length) {
        return { keys: new Set(), failed: true, note: 'no base revision for dict key diff', paths: i18nFiles };
      }
      const after = readFile(resolve(root, file), 'utf8');
      for (const base of bases) {
        const before = gitShow(root, base, file);
        if (before === null) {
          return {
            keys: new Set(),
            failed: true,
            note: `could not read base revision for ${file}`,
            paths: i18nFiles,
          };
        }
        for (const key of diffI18nKeys(before, after)) keys.add(key);
      }
    }
    return { keys, failed: false, note: null, paths: i18nFiles };
  } catch (error) {
    return {
      keys: new Set(),
      failed: true,
      note: `could not parse dict key diff (${error instanceof Error ? error.message : String(error)})`,
      paths: i18nFiles,
    };
  }
}

function formalImagesFor(options, articleId) {
  const images = Array.isArray(options.formalImages) ? options.formalImages : [];
  return images.filter((image) => image.articleId === articleId).map((image) => image.imageId);
}

/** A review hint, never proof that prose is correct or a requirement to change it. */
export function guideImpact(manifest, files, options = {}) {
  const changed = new Set(files);
  const changedKeys = options.changedKeys instanceof Set ? options.changedKeys : new Set(options.changedKeys ?? []);
  const keyDiffFailed = options.keyDiffFailed === true;
  const shared = files.filter((file) => HELP_SHELL.test(file));
  const globalStyles = files.filter((file) => GLOBAL_STYLE_PATHS.has(file));
  const scenarios = new Map(manifest.scenarios.map((scene) => [scene.id, scene]));
  const covered = new Set([...shared, ...globalStyles]);
  const hitImageIds = new Set();
  const articles = manifest.articles.filter((article) => article.state !== 'draft').flatMap((article) => {
    const hits = new Set(shared);
    const tests = new Set();
    const keys = new Set();
    for (const id of article.scenarios ?? []) {
      const scene = scenarios.get(id);
      if (!scene) continue;
      const matches = [...scene.sourcePaths, scene.testFile].filter((file) => changed.has(file));
      if (!matches.length && !shared.length && !globalStyles.length && !changedKeys.size) continue;
      matches.forEach((file) => {
        hits.add(file);
        covered.add(file);
      });
      if (matches.length || shared.length || globalStyles.length) tests.add(scene.testTitle);
    }
    for (const key of article.dictKeys ?? []) {
      if (changedKeys.has(key)) {
        keys.add(key);
        hits.add(`dictKey:${key}`);
      }
    }
    if (globalStyles.length) {
      globalStyles.forEach((file) => hits.add(file));
      for (const id of article.scenarios ?? []) {
        const scene = scenarios.get(id);
        if (scene?.testTitle) tests.add(scene.testTitle);
      }
    }
    // Local CSS listed on a scenario hits that article even without other source matches.
    for (const id of article.scenarios ?? []) {
      const scene = scenarios.get(id);
      if (!scene) continue;
      const styleHits = scene.sourcePaths.filter(
        (file) => changed.has(file) && /\.css$/.test(file) && !GLOBAL_STYLE_PATHS.has(file),
      );
      if (!styleHits.length) continue;
      styleHits.forEach((file) => {
        hits.add(file);
        covered.add(file);
      });
      tests.add(scene.testTitle);
    }
    if (!hits.size) return [];
    const images = formalImagesFor(options, article.id);
    images.forEach((id) => hitImageIds.add(id));
    return [{
      id: article.id,
      source: `user-guide/src/${article.source}`,
      updated: changed.has(`user-guide/src/${article.source}`),
      paths: [...hits].filter((path) => !path.startsWith('dictKey:')).sort(),
      keys: [...keys].sort(),
      tests: [...tests].sort(),
      images,
    }];
  });
  for (const file of files) {
    if (I18N_PATHS.has(file)) covered.add(file);
  }
  const unmapped = files.filter(
    (file) =>
      PRODUCT_PATH.test(file) &&
      !/\.(?:test|spec)\./.test(file) &&
      !I18N_PATHS.has(file) &&
      !covered.has(file),
  );
  const allFormal = Array.isArray(options.formalImages)
    ? options.formalImages.map((image) => image.imageId)
    : [];
  return {
    articles,
    unmapped,
    screenshotReview: globalStyles.length ? 'all' : null,
    images: globalStyles.length ? allFormal : [...hitImageIds].sort(),
    keyDiffFailed,
    keyDiffNote: options.keyDiffNote ?? null,
    keyDiffPaths: options.keyDiffPaths ?? [],
  };
}

function loadFormalImages(root) {
  const file = resolve(root, 'user-guide/screenshots.manifest.json');
  if (!existsSync(file)) return [];
  try {
    const shots = JSON.parse(readFileSync(file, 'utf8'));
    return Array.isArray(shots.images) ? shots.images : [];
  } catch {
    return [];
  }
}

export function reportGuideImpact(root, files, options = {}) {
  const file = resolve(root, 'user-guide/guide.json');
  if (!existsSync(file)) return;
  const keyDiff = resolveChangedDictKeys(root, files, { bases: options.bases });
  const formalImages = loadFormalImages(root);
  const report = guideImpact(JSON.parse(readFileSync(file, 'utf8')), files, {
    changedKeys: keyDiff.keys,
    keyDiffFailed: keyDiff.failed,
    keyDiffNote: keyDiff.note,
    keyDiffPaths: keyDiff.paths,
    formalImages,
  });
  const warnings = [];
  if (report.keyDiffFailed) {
    const note = `${report.keyDiffNote}; i18n paths: ${report.keyDiffPaths.join(', ') || '(none)'}. Not fan-out to all articles.`;
    console.log(`[user-guide-impact] REVIEW could not parse dict key diff; ${note}`);
    warnings.push(note);
  }
  if (report.screenshotReview === 'all') {
    const note = formalImages.length
      ? `global tokens.css changed; review the full formal screenshot set (${formalImages.map((image) => image.imageId).join(', ')})`
      : 'global tokens.css changed; review the full formal screenshot set when registered (none registered yet)';
    console.log(`[user-guide-impact] REVIEW ${note}`);
    warnings.push(note);
  }
  for (const article of report.articles) {
    const keyPart = article.keys.length ? `; keys ${article.keys.join(', ')}` : '';
    const imagePart = article.images?.length ? `; images ${article.images.join(', ')}` : '';
    const note = `${article.id}: review ${article.source} (${article.updated ? 'article also changed; correctness still needs review' : 'article unchanged; documentation edits may be unnecessary'}); affected by ${article.paths.slice(0, 8).join(', ') || '(dict keys only)'}${article.paths.length > 8 ? ', …' : ''}${keyPart}${imagePart}`;
    console.log(`[user-guide-impact] REVIEW ${note}`);
    if (article.tests.length) console.log(`[user-guide-impact] scenarios: ${article.tests.join(' | ')}`);
    if (!article.updated) warnings.push(note);
  }
  if (report.images.length) {
    console.log(`[user-guide-impact] images: ${report.images.join(', ')}`);
  } else if (report.articles.length || report.screenshotReview === 'all') {
    console.log('[user-guide-impact] images: (none registered yet)');
  }
  if (report.unmapped.length) {
    const note = `${report.unmapped.length} product path(s) have no published tutorial mapping yet; assess whether users need guidance: ${report.unmapped.slice(0, 8).join(', ')}${report.unmapped.length > 8 ? ', …' : ''}`;
    console.log(`[user-guide-impact] REVIEW ${note}`);
    warnings.push(note);
  }
  if (!report.articles.length && !report.unmapped.length && !report.keyDiffFailed && report.screenshotReview !== 'all') {
    console.log('[user-guide-impact] No mapped product changes. This does not establish documentation completeness.');
  }
  if (process.env.GITHUB_ACTIONS === 'true') {
    for (const note of warnings) {
      console.log(`::warning title=User guide review::${note.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')}`);
    }
  }
  return report;
}
