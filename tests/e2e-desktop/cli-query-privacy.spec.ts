import { expect, test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MetadataSnapshot } from '../../src/db/desktop/metadataSnapshot';
import type { MaterialOptions } from '../../src/db/desktop/materialTypes';
import type { AssetTargetView } from '../../src/db/desktop/projectAssetAssociations';
import type { NamingPreset } from '../../src/db/desktop/namingPresets';
import {
  chosenSessionId,
  desktopCall,
  launch,
  rememberChosenSession,
  restoreStartupSession,
  stubFolderDialog,
  waitForProjectOpenButton,
} from './project-flow.fixtures';

test('CLI reads phoneme presets after an Electron restart without consuming a number', async () => {
  const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
  if (!seed) throw Error('missing seed');
  const root = mkdtempSync(join(tmpdir(), 'jieyu-phoneme-'));
  const folder = join(root, 'project');
  const profile = join(root, 'user');
  cpSync(seed, folder, { recursive: true });
  const open = () => launch('cli-phoneme', profile);
  const app = await open();
  const { spawnfile: executable, spawnargs } = app.process();
  const entry = process.env.JIEYU_PACKAGED_APP
    ? []
    : [join(process.cwd(), 'electron/dist/main.js')];
  const command = (name: string, ...options: string[]) => {
    const env: NodeJS.ProcessEnv = { ...process.env, JIEYU_DESKTOP_USER_DATA: profile };
    delete env.ELECTRON_RUN_AS_NODE;
    // Match Playwright's Linux test process without adding switches to the CLI protocol.
    if (process.platform === 'linux' && spawnargs.includes('--no-sandbox'))
      env.ELECTRON_DISABLE_SANDBOX = '1';
    const child = spawnSync(
      executable,
      [
        ...entry,
        '--jieyu-cli',
        '--',
        name,
        ...(name === 'creation.catalog' ? [] : [folder]),
        ...options,
        '--json',
      ],
      {
        env,
        encoding: 'utf8',
        timeout: 30000,
      },
    );
    expect(child.status, child.error?.message ?? child.stderr).toBe(0);
    return JSON.parse(child.stdout).items;
  };
  const title = { und: '/ts/ contrasts' };
  let id: string;
  let catalog: string[];
  try {
    try {
      await stubFolderDialog(app, folder);
      await rememberChosenSession(app);
      const page = await app.firstWindow();
      await (await waitForProjectOpenButton(page, /^(Open project…|Open folder)$/)).click();
      const session = await chosenSessionId(app);
      const call = <T>(method: string, args: object) => desktopCall<T>(page, session, method, args);
      const { entries } = await call<{ entries: AssetTargetView[] }>('assets.targets', {
        kind: 'unit',
        query: 'one',
        offset: 0,
      });
      const unit = entries.find((row) => row.label.und === 'one')!;
      id = unit.manuscriptId!;
      await call('units.updateText', {
        unitId: unit.target.id,
        text: '/ŋ/',
        operationId: 'edit-ipa',
      });
      const saved = await call<MetadataSnapshot>('manuscripts.metadata.get', { id });
      await call('manuscripts.metadata.update', {
        id,
        expectedRevision: saved.revision,
        expectedGeneration: saved.lifecycleGeneration,
        operationId: 'title-ipa',
        patch: {
          title: title.und,
          objectLanguages: saved.objectLanguages,
          workingLanguages: saved.workingLanguages,
          newLanguages: [],
          material: {
            people: [],
            genres: [],
            keywords: ['kw'],
            newPeople: [],
            newTerms: [{ draftId: 'kw', kind: 'keyword', label: '/ŋ/' }],
            termRevisions: {},
          },
        },
      });
      await call('naming.edit', {
        action: 'create',
        name: '/ŋ/ contrasts',
        prefix: 'ipa',
        nextNumber: 9,
        operationId: 'create-ipa',
      });
    } finally {
      await app.close();
    }
    const reopened = await open();
    let rows: NamingPreset[];
    let terms: MaterialOptions['terms'];
    let targets: AssetTargetView[];
    try {
      const page = await reopened.firstWindow();
      const session = await restoreStartupSession(page);
      catalog = await page.evaluate(async () => {
        const result = await (
          window as unknown as Window & {
            jieyuDesktop: import('../../src/desktop/projectReadHost').DesktopReadHost;
          }
        ).jieyuDesktop.searchCreationLanguages!({
          query: 'eng',
          locale: 'en-US',
        });
        return result.entries.map((row: { draftId: string }) => row.draftId);
      });
      const call = <T>(method: string, args: object) => desktopCall<T>(page, session, method, args);
      rows = await call<NamingPreset[]>('naming.list', {});
      expect(await call('manuscripts.metadata.get', { id })).toMatchObject({ title });
      terms = (await call<MaterialOptions>('material.options', { kind: 'manuscript', id })).terms;
      targets = (
        await call<{ entries: AssetTargetView[] }>('assets.targets', {
          kind: 'unit',
          query: 'ŋ',
          offset: 0,
        })
      ).entries;
    } finally {
      await reopened.close();
    }
    const bytes = () => readFileSync(join(folder, 'project.sqlite'));
    const before = bytes();
    expect(command('manuscripts.list')).toContainEqual({ id, title });
    expect(command('project.overview')[0].manuscripts).toContainEqual(
      expect.objectContaining({ id, title }),
    );
    expect(terms).toContainEqual(expect.objectContaining({ label: '/ŋ/' }));
    expect(command('material.options', '--kind', 'manuscript', '--id', id)[0].terms).toEqual(terms);
    expect(targets).toHaveLength(1);
    expect(
      command('creation.catalog', '--query', 'eng').map((row: { id: string }) => row.id),
    ).toEqual(catalog);
    expect(command('workspace.filterSegments', '--manuscript', id, '--query', 'ŋ')).toMatchObject([
      { unitId: targets[0]!.target.id },
    ]);
    expect(command('assets.targets', '--kind', 'unit', '--query', 'ŋ')).toMatchObject(
      targets.map((row) => ({ id: row.target.id, label: row.label.und })),
    );
    const presets = command('naming.list');
    expect(presets).toEqual(rows);
    const preset = presets.find((row: NamingPreset) => row.name === '/ŋ/ contrasts');
    expect(preset).toMatchObject({ nextNumber: 9 });
    for (let i = 0; i < 2; i++) {
      expect(
        command('naming.preview', '--preset', preset.id, '--filename', 'Sample.PNG'),
      ).toMatchObject([{ number: 9, displayName: 'ipa0009.png' }]);
    }
    expect(bytes().equals(before)).toBe(true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
