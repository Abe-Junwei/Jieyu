import { cliEvidenceTests, verifiedCliPoints } from './lib/desktop-cli-evidence.mjs';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import {
  historyWritePoints,
  historyChannels,
  historyHandlers,
  historyTestProtection,
  operationPolicies,
  productHistoryPath,
} from './lib/desktop-history-inventory.mjs';

const manifestPath = 'scripts/desktop-history-coverage.json';
const contractPath = 'src/db/desktop/operationContract.ts';
const baselineCommit = '6578b2f22';
// Rebase changes the registration commit ID but preserves the initial manifest blob.
const inventoryBlob = '970076af3e0f8b9699ac16d1ca2229c1a9fd69a0';
const distributionPreferenceStorage = {
  'electron/distributionPreferences.ts#distributionPreferences.storageRefusal|domain-call:secretStoreRefusal': 1,
  'electron/distributionPreferences.ts#distributionPreferences.save|file:rmSync': 2,
  'electron/distributionPreferences.ts#distributionPreferences.save|file:mkdirSync': 1,
  'electron/distributionPreferences.ts#distributionPreferences.save|file:writeFileSync': 1,
  'electron/distributionPreferences.ts#distributionPreferences.save|file:renameSync': 1,
};
const placeSearchPreferencePoints = {
  'electron/main.ts#registerIpc.placePreferences|domain-call:placeSearchPreferences': 1,
  "electron/main.ts#registerIpc|ipc:'desktop:distribution-config'": 1,
  "electron/main.ts#registerIpc|ipc:'desktop:distribution-set-config'": 1,
};
const basemapPreferencePoints = {
  // Validate the active provider, the retained XYZ and incoming IPC settings separately.
  'electron/distributionPreferences.ts#storedMap.active|domain-call:validateBasemap': 1,
  'electron/distributionPreferences.ts#storedMap.savedXyz|domain-call:validateBasemap': 1,
  'electron/distributionPreferences.ts#basemapPreferences.save|domain-call:validateBasemap': 1,
  'electron/main.ts#registerIpc.tilePreferences|domain-call:basemapPreferences': 1,
  "electron/main.ts#registerIpc|ipc:'desktop:distribution-basemap'": 1,
  "electron/main.ts#registerIpc|ipc:'desktop:distribution-set-basemap'": 1,
};
const distributionPreferenceTest = 'tests/e2e-desktop/project-creation-form.spec.ts';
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
    let verifies = 0,
      asserts = 0,
      invokes = 0;
    function count(node) {
      if (ts.isCallExpression(node)) {
        const callee = node.expression.getText(source);
        if (callee === 'expect') asserts++;
        if (callee === 'verify') verifies++;
        if (/^(?:callDesktopSession|callDesktopFixture)$|\.call$/.test(callee)) invokes++;
      }
      ts.forEachChild(node, count);
    }
    if (body) count(body);
    bodies.set(key, {
      asserts,
      invokes,
      verifies,
      assertions: historyTestProtection(body?.getText(source) ?? '', file).assertions,
    });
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
  dispatch,
}) {
  const errors = [];
  const fail = (message) => errors.push(message);
  if (manifest.schemaVersion !== 1 || manifest.baselineCommit !== baselineCommit)
    fail('history baseline must remain 6578b2f22');
  const methods = manifest.methods ?? {};
  const cases = manifest.cases ?? {};
  const decisions = manifest.decisions ?? [];
  if (new Set(decisions.map((d) => d.id)).size !== decisions.length)
    fail('duplicate history decision id');
  const approved = (kind, key, before, after, id) =>
    decisions.some(
      (decision) =>
        (id === undefined || decision.id === id) &&
        decision.kind === kind &&
        decision.key === key &&
        decision.before === before &&
        decision.after === after &&
        ['id', 'reason', 'dialogueDate', 'approval', 'evidence'].every(
          (field) => typeof decision[field] === 'string' && decision[field].trim().length > 0,
        ),
    );
  const channels = historyChannels(points);
  const scenarioCache = new Map();
  function scenario(text, file, key) {
    if (!scenarioCache.has(text)) scenarioCache.set(text, scenarioBodies(text ?? '', file));
    return scenarioCache.get(text).get(key);
  }
  for (const [point, channel] of channels) {
    if (!manifest.entries?.[channel]?.trim())
      fail(`unregistered history entry ${point} (${channel})`);
  }
  if (dispatch) {
    const registered = manifest.handlers ?? {};
    for (const method of new Set([
      ...Object.keys(current),
      ...Object.keys(dispatch.handlers),
      ...Object.keys(registered),
    ])) {
      const handler = dispatch.handlers[method];
      const route = registered[method];
      if (
        !(method in current) ||
        !handler?.calls ||
        !/^[A-F][RUTHPXL]!? /.test(route) ||
        route.slice(route.indexOf(' ') + 1) !== handler.calls
      )
        fail(`missing or stale handler mapping ${handler?.writer ?? method}`);
      if (
        (current[method] === 'clear' || /^.P|^..!/.test(route)) &&
        !manifest.review?.[method]?.trim()
      )
        fail(`missing history impact and alternative ${method}`);
    }
    for (const channel of Object.keys(manifest.entries ?? {}))
      if (![...channels.values()].includes(channel)) fail(`stale history entry ${channel}`);
    for (const method of new Set([
      ...dispatch.coordinated,
      ...Object.keys(manifest.coordinated ?? {}),
    ]))
      if (!dispatch.coordinated.includes(method) || !manifest.coordinated?.[method]?.trim())
        fail(`missing or stale external coordination ${method}`);
    for (const section of ['branches', 'review'])
      for (const key of Object.keys(prior?.[section] ?? {}))
        if (!manifest[section]?.[key]?.trim() && !approved(section, key, prior[section][key], null))
          fail(`removed history ${section} mapping ${key}`);
  }
  for (const method of new Set([...Object.keys(current), ...Object.keys(methods)])) {
    if (!(method in current)) {
      fail(`stale history method ${method}`);
      continue;
    }
    if (!(method in methods)) {
      fail(`unregistered history method ${method}`);
      continue;
    }
    if (current[method] === 'clear' && frozen[method] !== 'clear')
      fail(`unknown clear method ${method}`);
    const registered = methods[method];
    if (registered === 'pending') {
      fail('pending history method ' + method);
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
    if (method === 'recordings.transcribe') {
      if (current[method] !== 'undoable')
        fail('transcription into a new unit must remain undoable');
      for (const branch of ['create', 'write'])
        if (!registered.includes(method + '|' + branch + '|desktop:call'))
          fail('missing transcription branch ' + branch);
    }
    if (method === 'layers.delete') {
      if (current[method] !== 'undoable') fail('layer edits must remain undoable');
      for (const mode of ['soft', 'migrate', 'purge'])
        if (!registered.includes('layers.delete|' + mode + '|desktop:call'))
          fail('missing layer deletion mode ' + mode);
    }
    for (const key of registered) {
      const entry = cases[key];
      if (!entry || entry.method !== method) fail(`missing case ${key} for ${method}`);
      else if (
        entry.expectedPolicy !==
        (key === 'layers.delete|purge|desktop:call' ||
        key === 'recordings.transcribe|write|desktop:call'
          ? 'preserve'
          : current[method])
      )
        fail(`history policy mismatch for ${key}`);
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
    if (
      entry.method === 'speakers.createAndAssign' &&
      (!entry.decisionId || !approved('policy', key, null, 'undoable', entry.decisionId))
    )
      fail(`unapproved speaker retention case ${key}`);
    if (
      key === 'exchange.importFile|annotation|desktop:call' &&
      (!entry.decisionId || !approved('policy', key, null, 'undoable', entry.decisionId))
    )
      fail('unapproved annotation retention case ' + key);
    if (
      (entry.method === 'assets.purge' ||
        entry.method === 'manuscripts.purge' ||
        entry.method === 'customFields.purgeDefinition') &&
      (entry.expectedPolicy !== 'history' ||
        !entry.decisionId ||
        !approved('policy', key, null, 'history', entry.decisionId))
    )
      fail(`unapproved purge case ${key}`);
    if (
      entry.expectedPolicy === 'preserve' &&
      (!entry.decisionId || !approved('policy', key, null, 'preserve', entry.decisionId))
    )
      fail(`unapproved preserve case ${key}`);
    if (
      dispatch &&
      (entry.writer !== dispatch.handlers[entry.method]?.writer || !manifest.entries?.[entry.entry])
    )
      fail(`invalid history writer or entry ${key}`);
    const old = prior?.cases?.[key];
    if (
      old &&
      (old.expectedPolicy !== entry.expectedPolicy || old.writer !== entry.writer) &&
      !approved('case', key, JSON.stringify(old), JSON.stringify(entry))
    )
      fail(`unapproved history case change ${key}`);
    const body = scenario(files[entry.test], entry.test, key);
    if (!body?.asserts || !body?.invokes || !body?.verifies)
      fail(`missing executable history scenario ${key}`);
    if (old && body) {
      const previous = scenario(priorFiles[old.test], old.test, key);
      for (const [assertion, count] of Object.entries(previous?.assertions ?? {}))
        if (
          (body.assertions[assertion] ?? 0) < count &&
          !approved(
            'scenario-assertion',
            `${key}|${assertion}`,
            count,
            body.assertions[assertion] ?? 0,
          )
        )
          fail(`removed history scenario assertion ${key}: ${assertion}`);
    }
  }
  for (const key of Object.keys(prior?.cases ?? {}))
    if (!(key in cases) && !approved('remove-case', key, JSON.stringify(prior.cases[key]), null))
      fail(`removed history case ${key}`);
  const placeSearchRegistered = approved(
    'device-preference',
    'place-search',
    null,
    'encrypted-device-only',
    'D-place-search-device-preference',
  );
  const basemapRegistered = approved(
    'device-preference',
    'xyz-basemap',
    null,
    'encrypted-device-only',
    'D-xyz-basemap-device-preference',
  );
  const testSource = (files[distributionPreferenceTest] ?? '').replace(
    "test.skip(!enabled, 'Dashboard feature is disabled');",
    '',
  );
  const prefEvidence =
    placeSearchRegistered || basemapRegistered
      ? historyTestProtection(testSource, distributionPreferenceTest)
      : null;
  if (placeSearchRegistered) {
    const assertions = [
      "expect(fs.readFileSync(saved).includes('pk.synthetic')).toBe(false)",
      "expect(await getSummary()).toEqual(persisted ? { provider: 'locationiq' } : null)",
      "expect(fs.existsSync(path.join(profile, 'preferences', 'place-search.bin'))).toBe(false)",
    ];
    if (
      prefEvidence.skipped.length ||
      assertions.some((assertion) => !prefEvidence.assertions[assertion])
    )
      fail('missing enabled place search preference evidence for encryption, reopening or removal');
  }
  if (basemapRegistered) {
    const assertions = Object.keys(prefEvidence.assertions);
    if (
      prefEvidence.skipped.length ||
      !prefEvidence.assertions[
        "expect(fs.readFileSync(basemapFile).includes('xyz-synthetic')).toBe(false)"
      ] ||
      !prefEvidence.assertions[
        "expect(fs.existsSync(path.join(profile, 'preferences', 'basemap.bin'))).toBe(false)"
      ] ||
      !assertions.some(
        (assertion) =>
          /^expect\(await getBasemap\(\)\)\.toEqual\(\s*basemapPersisted \?/.test(assertion) &&
          assertion.includes("host: 'tiles.example.test'"),
      )
    )
      fail('missing enabled XYZ basemap preference evidence for encryption, reopening or removal');
  }
  const storageRegistered =
    placeSearchRegistered &&
    (basemapRegistered || !Object.keys(basemapPreferencePoints).some((key) => points[key]));
  const cliPoints = verifiedCliPoints(files);
  for (const [key, count] of Object.entries(points)) {
    if (count <= (frozenPoints[key] ?? 0)) continue;
    if (cliPoints.get(key) === count) continue;
    if (
      (storageRegistered && count === distributionPreferenceStorage[key]) ||
      (placeSearchRegistered && count === placeSearchPreferencePoints[key]) ||
      (basemapRegistered && count === basemapPreferencePoints[key])
    )
      continue;
    const mapping = manifest.writerCases?.[key];
    if (
      mapping?.count !== count ||
      !Array.isArray(mapping.cases) ||
      !mapping.cases.length ||
      mapping.cases.some((name) => !cases[name])
    )
      fail(`unregistered history writer ${key}`);
    else if (
      key.includes('|receipt:') &&
      mapping.cases.some((name) => cases[name].method !== key.split('|receipt:')[1])
    )
      fail(`wrong method for receipt route ${key}`);
    else if (
      channels.has(key) &&
      mapping.cases.some((name) => cases[name].entry !== channels.get(key))
    )
      fail(`wrong entry for history writer ${key}`);
    else if (
      /\|(?:sql|file):/.test(key) &&
      mapping.cases.some((name) => cases[name].expectedPolicy === 'read')
    )
      fail(`write point cannot use a read-only scenario ${key}`);
  }
  for (const [file, oldText] of Object.entries(priorFiles)) {
    const before = historyTestProtection(oldText, file);
    const after = historyTestProtection(files[file] ?? '', file);
    for (const [call, count] of Object.entries(before.executors))
      if (
        (after.executors[call] ?? 0) < count &&
        !approved('executor', `${file}|${call}`, count, after.executors[call] ?? 0)
      )
        fail(`removed history executor ${file}: ${call}`);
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

export function runHistoryCoverage(root, base = 'origin/main', fetchMissing = false) {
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
  if (!base || /^0+$/.test(base)) throw new Error('missing comparison ref');
  function verifyBase() {
    git('cat-file', '-e', `${base}^{commit}`);
    git('merge-base', '--is-ancestor', baselineCommit, 'HEAD');
  }
  try {
    verifyBase();
  } catch (error) {
    if (!fetchMissing) throw error;
    const shallow = git('rev-parse', '--is-shallow-repository') === 'true';
    git('fetch', ...(shallow ? ['--unshallow'] : []), 'origin');
    verifyBase();
  }
  const manifest = JSON.parse(readFileSync(resolve(root, manifestPath), 'utf8'));
  const baseText = oldFile(base, manifestPath);
  const inventoryCommit =
    baseText === undefined
      ? git('log', '--format=%H', '--find-object=' + inventoryBlob, 'HEAD', '--', manifestPath)
          .split('\n')
          .find((ref) => ref && git('rev-parse', ref + ':' + manifestPath) === inventoryBlob)
      : undefined;
  const priorFile = (file) =>
    oldFile(base, file) ?? (inventoryCommit && oldFile(inventoryCommit, file));
  const priorText = baseText ?? priorFile(manifestPath);
  if (!priorText)
    throw new Error('missing history registration baseline; fetch complete Git history');
  const prior = JSON.parse(priorText);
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
  for (const test of cliEvidenceTests)
    if (existsSync(resolve(root, test))) files[test] = readFileSync(resolve(root, test), 'utf8');
  const devicePreferenceTest = resolve(root, distributionPreferenceTest);
  if (existsSync(devicePreferenceTest))
    files[distributionPreferenceTest] = readFileSync(devicePreferenceTest, 'utf8');
  const protectedNames = new Set([
    'src/db/desktop/historyCoverage.test.ts',
    'src/db/desktop/historyCoverage.cases.ts',
    ...Object.values(manifest.cases).map((entry) => entry.test),
    ...Object.values(prior.cases).map((entry) => entry.test),
  ]);
  const priorFiles = Object.fromEntries(
    [...protectedNames].flatMap((file) => {
      const text = priorFile(file);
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
    prior,
    dispatch: historyHandlers(files),
    current: operationPolicies(files[contractPath]),
    frozen: operationPolicies(oldFile(baselineCommit, contractPath)),
    points,
    frozenPoints,
    files,
    priorFiles,
  });
  for (const error of errors) console.error(`[desktop-history-coverage] ${error}`);
  for (const domain of 'ABCDEF') {
    const group = Object.keys(manifest.methods).filter((name) =>
      manifest.handlers?.[name]?.startsWith(domain),
    );
    const pendingNames = group.filter((name) => manifest.methods[name] === 'pending');
    const keys = group.flatMap((name) =>
      Array.isArray(manifest.methods[name]) ? manifest.methods[name] : [],
    );
    console.log(
      `[history ${domain}] registered: ${keys.join(', ') || '-'}; pending (${pendingNames.length}): ${pendingNames.join(', ') || '-'}; exceptions: ${keys.filter((k) => manifest.cases[k]?.decisionId).join(', ') || '-'}`,
    );
  }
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
    process.exitCode = runHistoryCoverage(
      process.cwd(),
      /^0+$/.test(base) ? 'origin/main' : base,
      true,
    );
  } catch (error) {
    console.error(`[desktop-history-coverage] ${error.message}`);
    process.exitCode = 1;
  }
}
