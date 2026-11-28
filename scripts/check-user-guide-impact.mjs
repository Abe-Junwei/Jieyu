import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** A review hint, never proof that prose is correct or a requirement to change it. */
export function guideImpact(manifest, files) {
  const changed = new Set(files);
  const shared = files.filter((file) =>
    /^(src\/(?:DesktopApp\.tsx|ai\/config\/featureFlags\.ts|i18n\/|styles\/|components\/TimelineAnnotationItem\.tsx)|electron\/helpWindow\.ts)/.test(file),
  );
  const scenarios = new Map(manifest.scenarios.map((scene) => [scene.id, scene]));
  const covered = new Set(shared);
  const articles = manifest.articles.filter((article) => article.state !== 'draft').flatMap((article) => {
    const hits = new Set(shared);
    const tests = new Set();
    for (const id of article.scenarios) {
      const scene = scenarios.get(id);
      if (!scene) continue;
      const matches = [...scene.sourcePaths, scene.testFile].filter((file) => changed.has(file));
      if (!matches.length && !shared.length) continue;
      matches.forEach((file) => { hits.add(file); covered.add(file); });
      tests.add(scene.testTitle);
    }
    if (!hits.size) return [];
    return [{ id: article.id, source: `user-guide/src/${article.source}`, updated: changed.has(`user-guide/src/${article.source}`), paths: [...hits].sort(), tests: [...tests].sort() }];
  });
  const unmapped = files.filter((file) =>
    /^(src\/(?:pages|desktop|components|hooks\/desktop|db\/desktop)\/|electron\/)/.test(file) &&
    !/\.(?:test|spec)\./.test(file) && !covered.has(file),
  );
  return { articles, unmapped };
}

export function reportGuideImpact(root, files) {
  const file = resolve(root, 'user-guide/guide.json');
  if (!existsSync(file)) return;
  const report = guideImpact(JSON.parse(readFileSync(file, 'utf8')), files);
  const warnings = [];
  for (const article of report.articles) {
    const note = `${article.id}: review ${article.source} (${article.updated ? 'article also changed; correctness still needs review' : 'article unchanged; documentation edits may be unnecessary'}); affected by ${article.paths.slice(0, 8).join(', ')}${article.paths.length > 8 ? ', …' : ''}`;
    console.log(`[user-guide-impact] REVIEW ${note}`);
    if (article.tests.length) console.log(`[user-guide-impact] scenarios: ${article.tests.join(' | ')}`);
    if (!article.updated) warnings.push(note);
  }
  if (report.unmapped.length) {
    const note = `${report.unmapped.length} product path(s) have no published tutorial mapping yet; assess whether users need guidance: ${report.unmapped.slice(0, 8).join(', ')}${report.unmapped.length > 8 ? ', …' : ''}`;
    console.log(`[user-guide-impact] REVIEW ${note}`);
    warnings.push(note);
  }
  if (!report.articles.length && !report.unmapped.length) console.log('[user-guide-impact] No mapped product changes. This does not establish documentation completeness.');
  if (process.env.GITHUB_ACTIONS === 'true') {
    for (const note of warnings) console.log(`::warning title=User guide review::${note.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')}`);
  }
  return report;
}

