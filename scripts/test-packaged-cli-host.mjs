// Packaged GUI regression: preload and utilityProcess must survive the entry split and fuse change.
import { _electron } from '@playwright/test';
import {
  cpSync,
  readFileSync,
  writeFileSync,
  mkdtempSync,
  realpathSync,
  existsSync,
  mkdirSync,
  rmSync,
} from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const home = realpathSync(mkdtempSync(join(tmpdir(), 'cli-home-')));
const profile = join(home, 'profile');
const parent = join(home, 'projects');
mkdirSync(parent);
const mac = process.platform === 'darwin';
const macHome = mac ? { HOME: home, CFFIXED_USER_HOME: home } : {};
if (mac) {
  // Without a default keychain in this isolated home, the first safeStorage
  // write waits for macOS to ask the user to create one.
  const dir = join(home, 'Library', 'Keychains');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'login.keychain-db');
  const env = { ...process.env, ...macHome };
  execFileSync('/usr/bin/security', ['create-keychain', '-p', randomUUID(), file], { env });
  const selected = execFileSync('/usr/bin/security', ['default-keychain', '-d', 'user'], {
    env,
    encoding: 'utf8',
  });
  assert.equal(selected.trim(), '"' + file + '"');
}
const launch = () =>
  _electron.launch({
    executablePath: resolve(process.argv[2]),
    args: [],
    env: {
      ...process.env,
      ...macHome,
      JIEYU_DESKTOP_USER_DATA: profile,
      JIEYU_DESKTOP_HIDE_WINDOW: '1',
    },
    timeout: 45000,
  });
const folder = join(parent, 'CLI standalone');
const input = join(home, 'request.json');
const request = { operationId: randomUUID(), name: 'Synthetic CLI speaker' };
const cmd = mac ? join(home, '.local/bin/jieyu') : resolve(process.argv[3]);

function invoke(exitCode, ...args) {
  const result = spawnSync(mac ? basename(cmd) : cmd, [...args, '--json'], {
    encoding: 'utf8',
    timeout: 30000,
    env: {
      ...process.env,
      ...(mac ? { ...macHome, PATH: join(home, '.local/bin') + ':/usr/bin:/bin' } : {}),
      JIEYU_DESKTOP_USER_DATA: profile,
    },
  });
  if (result.error) throw result.error;
  assert.equal(result.status, exitCode, result.stderr);
  return JSON.parse(result.stdout);
}
const speaker = (exitCode, ...args) =>
  invoke(exitCode, 'speakers.create', folder, '--input', input, ...args);

function standaloneWrite() {
  const snapshot = () => readFileSync(join(folder, 'project.sqlite'));
  const before = snapshot();
  writeFileSync(input, JSON.stringify(request));
  const preview = speaker(0);
  assert.equal(preview.status, 'preview');
  assert.ok(preview.confirmation && preview.code);
  assert.equal(speaker(0, '--verify').status, 'not-submitted');
  assert.equal(speaker(2, '--confirm', preview.confirmation + 'x').error, 'invalidConfirmation');
  assert.equal(preview.undo, 'none');
  assert.deepEqual(snapshot(), before);
  const committed = speaker(0, '--confirm', preview.confirmation);
  assert.equal(committed.status, 'committed');
  assert.equal(committed.projectId, preview.projectId);
  assert.ok(committed.speakerId);
  const directory = invoke(0, 'speakers.list', folder, '--project-id', committed.projectId);
  assert.deepEqual(directory.items, [
    { id: committed.speakerId, name: request.name, code: preview.code },
  ]);
  const people = invoke(0, 'participants.directory', folder, '--group', 'unassigned');
  assert.equal(people.items[0].id, committed.speakerId);
  const person = invoke(0, 'participants.detail', folder, '--participant', committed.speakerId);
  assert.equal(person.items[0].name, request.name);
  const after = snapshot();
  assert.notDeepEqual(after, before);
  const verify = () => {
    const receipt = speaker(0, '--verify');
    assert.equal(receipt.status, 'committed');
    assert.equal(receipt.speakerId, committed.speakerId);
    assert.equal(receipt.projectId, committed.projectId);
  };
  verify();
  const replay = speaker(0, '--confirm', preview.confirmation);
  assert.equal(replay.status, 'committed');
  assert.equal(replay.speakerId, committed.speakerId);
  writeFileSync(input, JSON.stringify({ ...request, name: 'Conflict' }));
  assert.equal(speaker(6, '--confirm', preview.confirmation).status, 'conflict');
  writeFileSync(input, JSON.stringify(request));
  assert.deepEqual(snapshot(), after);
  return { id: committed.speakerId, code: preview.code, verify };
}

async function menu(app, installed) {
  assert.equal(realpathSync(await app.evaluate(({ app }) => app.getPath('home'))), home);
  const result = await app.evaluate(({ Menu, dialog }) => {
    const item = Menu.getApplicationMenu().getMenuItemById('jieyu-cli');
    let msg;
    dialog.showMessageBox = async (o) => {
      msg = o.message;
      return { response: 0 };
    };
    const label = item.label;
    item.click();
    return { label, next: item.label, msg };
  });
  console.log(result);
  assert.notEqual(result.label, result.next);
  assert.equal(existsSync(cmd), installed);
}

async function readBack(app, expected) {
  const page = await app.firstWindow({ timeout: 30000 });
  await page.getByRole('main').waitFor({ timeout: 30000 });
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] });
  }, folder);
  const { sessionId, people, receipt } = await page.evaluate(async ({ operationId, name }) => {
    const host = window.jieyuDesktop;
    const { sessionId } = await host.chooseDesktopFolder();
    return {
      sessionId,
      people: await host.desktopCall(sessionId, 'speakers.list', {}),
      receipt: await host.desktopCall(sessionId, 'units.inspectEdit', {
        operationId,
        kind: 'speakerCreate',
        payload: { name },
      }),
    };
  }, request);
  assert.equal(people.length, 1);
  const [person] = people;
  assert.equal(person.id, expected.id);
  assert.equal(person.code, expected.code);
  assert.equal(person.name, request.name);
  assert.deepEqual(person.directoryRoles ?? [], []);
  assert.equal(receipt.status, 'committed');
  assert.equal(receipt.result.id, expected.id);
  assert.equal(speaker(3, '--verify').error, 'busy');
  await page.evaluate((id) => window.jieyuDesktop.closeDesktopSession(id), sessionId);
  expected.verify();
}

// Only use synthetic settings in the throwaway GUI profile. Every query starts
// a fresh installed CLI process, independent of the host's preference cache.
async function mapSummaries(app, page) {
  const basemap = 'map.basemapSummary',
    places = 'map.providerSummary';
  const check = (command, provider) => {
    assert.equal(invoke(2, command).error, 'denied');
    assert.deepEqual(invoke(0, command, '--device'), {
      schemaVersion: 1,
      command,
      items: [{ provider }],
    });
  };
  const save = async (config) => {
    const summary = await page.evaluate(
      (value) =>
        value.provider === 'xyz'
          ? window.jieyuDesktop.setBasemap(value)
          : window.jieyuDesktop.setPlaceSearchConfig(value),
      config,
    );
    assert.equal(summary.provider, config.provider);
    return summary.sessionOnly === true;
  };
  const xyz = {
    provider: 'xyz',
    template: 'https://tiles.example.test/{z}/{x}/{y}.png?key=synthetic',
    attribution: 'Synthetic',
  };
  const location = { provider: 'locationiq', token: 'pk.synthetic' };
  const nominatim = { provider: 'nominatim', endpoint: 'https://places.example.test/search' };
  console.log('Saving synthetic map preferences with system storage.');
  assert.equal(await save(xyz), false, 'The installed app must persist map settings');
  check(basemap, 'xyz');
  for (const config of [location, nominatim]) {
    assert.equal(await save(config), false);
    check(places, config.provider);
  }
  console.log('Installed CLI read stored XYZ, LocationIQ and Nominatim provider types.');
  // Inject a storage outage in this disposable GUI only, with the last
  // persisted provider still visible to an independent process.
  await app.evaluate(({ safeStorage }) => {
    safeStorage.isAsyncEncryptionAvailable = async () => false;
  });
  assert.equal(await save(location), true);
  check(places, 'nominatim');
  for (const [stem, command] of [
    ['basemap', basemap],
    ['place-search', places],
  ]) {
    const file = join(profile, 'preferences', stem + '.bin');
    writeFileSync(file, 'unreadable synthetic configuration');
    check(command, null);
    assert.equal(readFileSync(file, 'utf8'), 'unreadable synthetic configuration');
  }
  console.log('Installed CLI ignored temporary and unreadable map settings.');
}

let app = await launch();
try {
  const page = await app.firstWindow({ timeout: 30000 });
  await page.getByRole('main').waitFor({ timeout: 30000 });
  assert.equal(await page.evaluate(() => window.jieyuDesktop.projectReadEnabled), true);
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] });
  }, parent);
  const creation = await page.evaluate(async () => {
    const host = window.jieyuDesktop;
    const grant = await host.chooseProjectCreationParent(null);
    const fields = {
      title: { und: 'CLI fixture' },
      objectLanguages: [{ languageId: 'karang', orthographyId: null }],
      workingLanguages: [{ languageId: 'karang', orthographyId: null }],
      newLanguages: [
        { draftId: 'karang', definition: { name: { und: 'Karang' }, sourceType: 'user-custom' } },
      ],
      fieldValues: {},
    };
    return host.createConfiguredProject(grant.grantId, fields);
  });
  assert.equal(creation.state, 'committed', JSON.stringify(creation));
  console.log('Packaged GUI created a project.');

  if (mac) await menu(app, true);
  await app.close();
  app = null;
  cpSync(join(parent, 'CLI fixture'), folder, { recursive: true });
  assert.equal(invoke(0, 'inspect', folder).manuscripts, 0);
  const expected = standaloneWrite();
  console.log('Installed CLI wrote and verified the standalone speaker.');
  app = await launch();
  await readBack(app, expected);
  await app.close();
  app = null;
  const projectId = invoke(0, 'project.get', folder).source.projectId;
  for (const command of ['recent.list', 'center.recycle', 'center.backups']) {
    assert.equal(invoke(2, command).error, 'denied');
    const result = invoke(0, command, '--project', folder, '--project-id', projectId);
    assert.equal(result.items[0].projectId, projectId);
    assert.doesNotMatch(JSON.stringify(result), /CLI standalone|backupLocation|absolutePath|token/);
  }
  for (const command of ['map.basemapSummary', 'map.providerSummary']) {
    assert.equal(invoke(2, command).error, 'denied');
    assert.deepEqual(invoke(0, command, '--device').items, [
      { provider: command === 'map.basemapSummary' ? 'osm' : null },
    ]);
  }
  console.log('Installed CLI verified project grants and default map settings.');
  const profileRequest = {
    projectId,
    operationId: randomUUID(),
    fields: { name: 'private-person', phone: 'private-phone' },
    projectRoles: ['researcher'],
    languages: [
      {
        id: 'Ａ-💬',
        languageId: null,
        externalLabel: '/ŋ/',
        relationship: 'native',
        fromChildhood: true,
        acquiredAge: null,
        proficiency: 'fluent',
        frequency: 'daily',
        listening: 'advanced',
        speaking: 'fluent',
        reading: 'unknown',
        writing: 'inapplicable',
      },
    ],
  };
  const personArgs = ['participants.create', folder, '--input', input];
  const [language] = profileRequest.languages;
  for (const patch of [{ id: '/Users/synthetic/secret' }, { writing: 'unsupported' }]) {
    writeFileSync(
      input,
      JSON.stringify({ ...profileRequest, languages: [{ ...language, ...patch }] }),
    );
    assert.equal(invoke(2, ...personArgs).error, 'usage');
  }
  writeFileSync(input, JSON.stringify(profileRequest));
  const preview = invoke(0, ...personArgs);
  assert.equal(preview.status, 'preview');
  const committed = invoke(0, ...personArgs, '--confirm', preview.confirmation);
  assert.equal(committed.status, 'committed');
  assert.doesNotMatch(JSON.stringify([committed, preview]), /private-person|private-phone/);
  assert.deepEqual(invoke(0, ...personArgs, '--verify'), committed);
  const detail = invoke(0, 'participants.detail', folder, '--participant', committed.participantId);
  assert.doesNotMatch(JSON.stringify(detail), /private-phone/);
  assert.deepEqual(detail.items[0].profile.languages, [
    {
      id: language.id,
      languageId: null,
      externalLabel: '/ŋ/',
      relationship: 'native',
      fromChildhood: true,
    },
  ]);
  app = await launch();
  const nextPage = await app.firstWindow({ timeout: 30000 });
  await nextPage.getByRole('main').waitFor({ timeout: 30000 });
  const person = await nextPage.evaluate(async (id) => {
    const host = window.jieyuDesktop;
    const { sessionId } = await host.restoreStartupProject();
    if (!sessionId) throw new Error('Project not restored');
    const result = await host.desktopCall(sessionId, 'participants.detail', { id });
    // The renderer owns this restored session until application shutdown.
    return result.data;
  }, committed.participantId);
  assert.equal(person.fields.phone, profileRequest.fields.phone);
  assert.deepEqual(person.projectRoles, profileRequest.projectRoles);
  for (const [key, value] of Object.entries(language))
    assert.equal(person.languages[0][key], value);
  console.log('Restarted GUI read the participant and language fields.');
  await mapSummaries(app, nextPage);
  console.log(
    'Installed CLI verified five authorized device reads and a participant after GUI restart.',
  );
  if (mac) await menu(app, false);
  console.log(
    'Installed CLI created one unassigned speaker. Restarted GUI verified number and receipt.',
  );
} finally {
  await app?.close();
  rmSync(home, { recursive: true, force: true });
}
