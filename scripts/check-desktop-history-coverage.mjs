import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import {
  historyWritePoints,
  historyTestProtection,
  operationPolicies,
  productHistoryPath,
} from './lib/desktop-history-inventory.mjs';

const manifestPath = 'scripts/desktop-history-coverage.json';
const contractPath = 'src/db/desktop/operationContract.ts';
const baselineCommit = '6578b2f22';
const pilotCommit = '55699a71d';
const policies = new Set([
  'read',
  'undoable',
  'replace-on-success',
  'clear',
  'preserve',
  'history',
]);

function scenarioBodies(text, file) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const functions = new Map();
  const bodies = new Map();
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name && node.body)
      functions.set(node.name.text, node.body);
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'coverageScenarios') {
      let object = node.initializer;
      while (object && (ts.isSatisfiesExpression(object) || ts.isAsExpression(object)))
        object = object.expression;
      if (object && ts.isObjectLiteralExpression(object))
        for (const property of object.properties)
          if (ts.isPropertyAssignment(property) && ts.isStringLiteralLike(property.name))
            bodies.set(property.name.text, property.initializer);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  for (const [key, original] of bodies) {
    const body = ts.isIdentifier(original) ? functions.get(original.text) : original;
    let asserts = 0,
      invokes = 0;
    function count(node) {
      if (ts.isCallExpression(node)) {
        const callee = node.expression.getText(source);
        if (callee === 'expect') asserts++;
        if (/^(?:callDesktopSession|callDesktopFixture)$|\.call$/.test(callee)) invokes++;
      }
      ts.forEachChild(node, count);
    }
    if (body) count(body);
    bodies.set(key, { asserts, invokes });
  }
  return bodies;
}

export function checkHistoryCoverage({
  manifest,
  prior,
  current,
  frozen,
  points = {},
  frozenPoints = {},
  files = {},
  priorFiles = {},
}) {
  const errors = [];
  const fail = (message) => errors.push(message);
  if (manifest.schemaVersion !== 1 || manifest.baselineCommit !== baselineCommit)
    fail('history baseline must remain 6578b2f22');
  const methods = manifest.methods ?? {};
  const cases = manifest.cases ?? {};
  const decisions = manifest.decisions ?? [];
  const approved = (kind, key, before, after) =>
    decisions.some(
      (decision) =>
        decision.kind === kind &&
        decision.key === key &&
        decision.before === before &&
        decision.after === after &&
        ['id', 'reason', 'dialogueDate', 'approval', 'evidence'].every(
          (field) => typeof decision[field] === 'string' && decision[field].trim().length > 0,
        ),
    );
  for (const method of new Set([...Object.keys(current), ...Object.keys(methods)])) {
    if (!(method in current)) {
      fail(`stale history method ${method}`);
      continue;
    }
    if (!(method in methods)) {
      fail(`unregistered history method ${method}`);
      continue;
    }
    const registered = methods[method];
    if (registered === 'pending') {
      if (!(method in frozen) || current[method] !== frozen[method])
        fail(`new or changed pending method ${method}`);
      if (prior?.methods?.[method] !== undefined && prior.methods[method] !== 'pending')
        fail(`history coverage regressed to pending: ${method}`);
      continue;
    }
    if (
      !Array.isArray(registered) ||
      !registered.length ||
      new Set(registered).size !== registered.length
    ) {
      fail(`empty or duplicate history cases for ${method}`);
      continue;
    }
    if (current[method] === 'keep') fail(`migrated method still declares keep: ${method}`);
    for (const key of registered) {
      const entry = cases[key];
      if (!entry || entry.method !== method) fail(`missing case ${key} for ${method}`);
      else if (entry.expectedPolicy !== current[method]) fail(`history policy mismatch for ${key}`);
    }
  }
  for (const [key, entry] of Object.entries(cases)) {
    if (key !== `${entry.method}|${entry.branch}|${entry.entry}`)
      fail(`invalid history case key ${key}`);
    if (!Array.isArray(methods[entry.method]) || !methods[entry.method].includes(key))
      fail(`orphan history case ${key}`);
    if (
      !policies.has(entry.expectedPolicy) ||
      entry.status !== 'verified' ||
      !['branch', 'entry', 'writer', 'test'].every(
        (name) => typeof entry[name] === 'string' && entry[name].trim(),
      )
    )
      fail(`incomplete history case ${key}`);
    if (entry.expectedPolicy === 'preserve' && !approved('policy', key, null, 'preserve'))
      fail(`unapproved preserve case ${key}`);
    const old = prior?.cases?.[key];
    if (
      old &&
      (old.expectedPolicy !== entry.expectedPolicy || old.writer !== entry.writer) &&
      !approved('case', key, JSON.stringify(old), JSON.stringify(entry))
    )
      fail(`unapproved history case change ${key}`);
    const body = scenarioBodies(files[entry.test] ?? '', entry.test).get(key);
    if (!body?.asserts || !body?.invokes) fail(`missing executable history scenario ${key}`);
  }
  for (const key of Object.keys(prior?.cases ?? {}))
    if (!(key in cases) && !approved('remove-case', key, JSON.stringify(prior.cases[key]), null))
      fail(`removed history case ${key}`);
  for (const [key, count] of Object.entries(points)) {
    if (count <= (frozenPoints[key] ?? 0)) continue;
    const mapping = manifest.writerCases?.[key];
    if (
      mapping?.count !== count ||
      !Array.isArray(mapping.cases) ||
      !mapping.cases.length ||
      mapping.cases.some((name) => !cases[name])
    )
      fail(`unregistered history writer ${key}`);
    else if (
      /\|(?:sql|file):/.test(key) &&
      mapping.cases.some((name) => cases[name].expectedPolicy === 'read')
    )
      fail(`write point cannot use a read-only scenario ${key}`);
  }
  for (const [file, oldText] of Object.entries(priorFiles)) {
    const before = historyTestProtection(oldText, file);
    const after = historyTestProtection(files[file] ?? '', file);
    for (const [assertion, count] of Object.entries(before.assertions))
      if (
        (after.assertions[assertion] ?? 0) < count &&
        !approved('assertion', `${file}|${assertion}`, count, after.assertions[assertion] ?? 0)
      )
        fail(`removed history assertion ${file}: ${assertion}`);
  }
  for (const [file, text] of Object.entries(files))
    if (
      /historyCoverage.*\.(?:test|cases|[a-z]+)\.ts$/.test(file) &&
      historyTestProtection(text, file).skipped.length
    )
      fail(`skipped or focused history test ${file}`);
  return errors;
}

export function runHistoryCoverage(root, base = 'origin/main') {
  const git = (...args) =>
    execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trimEnd();
  const oldFile = (ref, file) => {
    try {
      return git('show', `${ref}:${file}`);
    } catch {
      return undefined;
    }
  };
  git('cat-file', '-e', `${base}^{commit}`);
  git('merge-base', '--is-ancestor', baselineCommit, 'HEAD');
  const manifest = JSON.parse(readFileSync(resolve(root, manifestPath), 'utf8'));
  const priorText = oldFile(base, manifestPath);
  const currentFiles = [
    ...new Set(
      git(
        'ls-files',
        '-co',
        '-z',
        '--exclude-standard',
        '--',
        'electron',
        'src/desktop',
        'src/db/desktop',
      )
        .split('\0')
        .filter(Boolean),
    ),
  ].filter((file) => existsSync(resolve(root, file)));
  const frozenFiles = git(
    'ls-tree',
    '-r',
    '--name-only',
    '-z',
    baselineCommit,
    '--',
    'electron',
    'src/desktop',
    'src/db/desktop',
  )
    .split('\0')
    .filter(Boolean);
  const files = Object.fromEntries(
    currentFiles
      .filter((file) => /\.tsx?$/.test(file))
      .map((file) => [file, readFileSync(resolve(root, file), 'utf8')]),
  );
  const inventory = (names, read) =>
    Object.assign(
      {},
      ...names.filter(productHistoryPath).map((file) => historyWritePoints(read(file), file)),
    );
  const points = inventory(currentFiles, (file) => files[file]);
  const frozenPoints = inventory(frozenFiles, (file) => oldFile(baselineCommit, file));
  const protectedNames = new Set([
    'src/db/desktop/historyCoverage.test.ts',
    'src/db/desktop/historyCoverage.cases.ts',
    ...Object.values(manifest.cases).map((entry) => entry.test),
    ...Object.values(priorText ? JSON.parse(priorText).cases : {}).map((entry) => entry.test),
  ]);
  const priorFiles = Object.fromEntries(
    [...protectedNames].flatMap((file) => {
      const text = oldFile(base, file) ?? oldFile(pilotCommit, file);
      if (
        text === undefined &&
        [
          'src/db/desktop/historyCoverage.test.ts',
          'src/db/desktop/historyCoverage.cases.ts',
        ].includes(file)
      )
        throw new Error(
          `missing history protection baseline for ${file}; fetch complete Git history`,
        );
      return text === undefined ? [] : [[file, text]];
    }),
  );
  const errors = checkHistoryCoverage({
    manifest,
    prior: priorText ? JSON.parse(priorText) : undefined,
    current: operationPolicies(files[contractPath]),
    frozen: operationPolicies(oldFile(baselineCommit, contractPath)),
    points,
    frozenPoints,
    files,
    priorFiles,
  });
  for (const error of errors) console.error(`[desktop-history-coverage] ${error}`);
  const pending = Object.values(manifest.methods).filter((value) => value === 'pending').length;
  console.log(
    `[desktop-history-coverage] ${Object.keys(manifest.methods).length} methods; ${Object.keys(manifest.cases).length} scenarios; ${pending} pending; ${Object.keys(points).length} writer points inspected; ${errors.length} violation(s). Frozen writer points remain pending review, not verified coverage.`,
  );
  return errors.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const index = process.argv.indexOf('--base');
  const base = index === -1 ? 'origin/main' : process.argv[index + 1];
  try {
    if (!base) throw new Error('missing --base ref');
    process.exitCode = runHistoryCoverage(process.cwd(), /^0+$/.test(base) ? 'origin/main' : base);
  } catch (error) {
    console.error(`[desktop-history-coverage] ${error.message}`);
    process.exitCode = 1;
  }
}
