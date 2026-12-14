import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { reportGuideImpact } from './check-user-guide-impact.mjs';
import { flagChanges, registry } from './guide-flags.mjs';
import { classifications, records, validateRecord } from './guide-records.mjs';

const start = '3304543359a882e5974bf4a0e363e1178f0daf65';
const guide = 'user-guide/guide.json';
const prefix = '[user-guide-impact] ';

function warn(note) {
  const message = note.replace(/[\r\n]/g, ' ');
  console.log(prefix + message);
  if (process.env.GITHUB_ACTIONS === 'true')
    console.log('::warning title=User guide review::' + message.replaceAll('%', '%25'));
}

function snapshot(root, git, rev) {
  const cache = new Map();
  function read(file) {
    if (cache.has(file)) return cache.get(file);
    if (!file || file.includes('\\') || file.split('/').some((part) => !part || part === '..'))
      throw new Error('invalid source path');
    try {
      cache.set(
        file,
        rev ? git('show', rev + ':' + file) : readFileSync(resolve(root, file), 'utf8'),
      );
    } catch (e) {
      if (rev ? e.status !== 128 : e.code !== 'ENOENT') throw e;
      cache.set(file, null);
    }
    return cache.get(file);
  }
  const manifest = JSON.parse(read(guide) ?? '{"articles":[],"scenarios":[]}');
  return { manifest, read };
}

function flagReviews(before, after, objects) {
  if (!before.read(registry) && !after.read(registry)) return;
  const { keys, known, notes, modules } = flagChanges(before.read, after.read);
  for (const note of notes) warn('REVIEW ' + note);
  const mapped = new Map();
  for (const { manifest } of [before, after]) {
    for (const scene of manifest.scenarios) {
      const flags = scene.flagKeys ?? [];
      if (!Array.isArray(flags)) {
        warn('INVALID flagKeys ' + scene.id);
        continue;
      }
      for (const key of new Set(flags)) {
        if (
          manifest === after.manifest &&
          (!known.has(key) || flags.indexOf(key) !== flags.lastIndexOf(key))
        )
          warn('INVALID flagKeys ' + scene.id + ' ' + key);
        if (!keys.includes(key)) continue;
        if (!mapped.has(key)) mapped.set(key, new Set());
        for (const article of manifest.articles)
          if (article.scenarios?.includes(scene.id))
            mapped.get(key).add(article.id + ' (' + scene.id + ')');
      }
    }
  }
  for (const key of keys) {
    objects.set('flag/' + key, true);
    warn('REVIEW flag/' + key + ' → ' + ([...(mapped.get(key) ?? [])].join(', ') || 'UNMAPPED'));
  }
  return modules;
}

function reviewRecords(git, range, objects, before, after) {
  const seen = new Map();
  const log = git('log', '-z', '--format=%H%x00%B', range, '--').split('\0');
  for (let i = 0; i + 1 < log.length; i += 2) {
    const sha = log[i];
    let rows;
    try {
      rows = records(log[i + 1]);
    } catch (error) {
      warn('INCOMPLETE ' + sha + ' ' + error.message);
      continue;
    }
    const commitEntries = new Map();
    for (const { line, value } of rows) {
      const source = sha + ':' + line;
      const key = value.split(/\s+/)[0];
      if (!objects.has(key)) {
        warn('UNMATCHED object ' + key + ' ' + source);
        continue;
      }
      if (!seen.has(key)) seen.set(key, new Set());
      const entries = seen.get(key);
      if (commitEntries.has(key) && commitEntries.get(key) !== value)
        warn('CONFLICT ' + key + ' ' + source);
      commitEntries.set(key, value);
      if (entries.has(value)) continue;
      entries.add(value);
      try {
        const issue = validateRecord(value, before, after);
        if (issue) warn('INVALID ' + value + ' (' + issue + ') ' + source);
        else console.log(prefix + 'REVIEW ' + value + ' ' + source);
      } catch (error) {
        warn('INCOMPLETE ' + value + ' ' + error.message);
      }
    }
  }
  for (const [key, required] of objects) {
    if (!seen.has(key))
      warn(required === true ? 'MISSING ' + key : 'REVIEW ' + key + ' (' + required + ')');
  }
}

export function reportRanges(root, { bases, head, pr, replay }) {
  const git = (...args) =>
    execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 32 * 1024 * 1024,
    });
  const commit = (ref) =>
    git('rev-parse', '--verify', '--end-of-options', ref + '^{commit}').trim();
  const common = (a, b) => git('merge-base', a, b).trim();
  const h = commit(head ?? 'HEAD');
  function compare(base, target, checkRecords) {
    const files = git(
      'diff',
      '--no-renames',
      '--name-only',
      '-z',
      base,
      ...(target ? [target] : []),
      '--',
    ).split('\0');
    if (!target) files.push(...git('ls-files', '--others', '--exclude-standard', '-z').split('\0'));
    const paths = files.filter(Boolean);
    if (!paths.length) return;
    const range = base + '..' + (target ?? 'WORKTREE');
    console.log(prefix + (target ? 'COMMITTED ' : 'PREVIEW ') + range);
    const before = snapshot(root, git, base),
      after = snapshot(root, git, target);
    const objects = classifications(paths, before, after);
    let flagModules;
    try {
      flagModules = flagReviews(before, after, objects);
    } catch (error) {
      warn('INCOMPLETE flags: ' + error.message);
    }
    if (objects.size && checkRecords) reviewRecords(git, range, objects, before, after);
    else for (const key of objects.keys()) console.log(prefix + 'PREVIEW ' + key);
    if (paths.includes(guide)) warn('REVIEW guide.json mappings');
    if (after.read(guide))
      reportGuideImpact(root, paths, {
        bases: [base],
        flagModules,
        manifest: after.manifest,
        hasReview: objects.size || paths.includes(guide),
        readFile: (file) => after.read(relative(root, file).replaceAll('\\', '/')),
        formalImages:
          JSON.parse(after.read('user-guide/screenshots.manifest.json') ?? '{}').images ?? [],
      });
  }
  for (const ref of new Set(bases)) {
    try {
      let b = commit(ref);
      if (pr) b = common(b, h);
      if (b === h) continue;
      if (common(b, h) !== b) throw new Error('diverged comparison range');
      if (!replay) {
        if (common(start, h) !== start) {
          warn('INCOMPLETE head predates or diverges from trial baseline, preview only');
          compare(b, h, false);
          continue;
        }
        if (common(start, b) === b) b = start;
        else if (common(start, b) !== start) throw new Error('ambiguous trial baseline');
      }
      compare(b, h, true);
    } catch (error) {
      warn('INCOMPLETE ' + error.message);
    }
  }
  if (!head) compare(h, null, false);
}
