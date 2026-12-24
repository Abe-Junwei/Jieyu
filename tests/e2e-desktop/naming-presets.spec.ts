import { expect, test } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import type { NamingPreset } from '../../src/db/desktop/namingPresets';
import type { AssetSnapshot } from '../../src/db/desktop/projectAssets';
import type { previewPresetImport } from '../../src/db/desktop/namingPresetImport';
import {
  launch,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  restoreStartupSession,
  desktopCall,
} from './project-flow.fixtures';

test('1d6b preset consumption survives an Electron restart with independent counters', async () => {
  const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
  if (!seed) throw Error('missing seed');
  const root = mkdtempSync(join(tmpdir(), 'jieyu-preset-'));
  const folder = join(root, 'project');
  const source = join(root, 'private.txt');
  const profile = join(root, 'user');
  cpSync(seed, folder, { recursive: true });
  rmSync(join(folder, '.jieyu.lock'), { force: true, recursive: true });
  writeFileSync(source, 'Synthetic naming test');
  let app = await launch('preset', profile);
  const open = async () => {
    await stubFolderDialog(app, folder);
    await rememberChosenSession(app);
    const page = await app.firstWindow();
    await page
      .locator('main')
      .getByRole('button', { name: /^(Open project…|打开项目…|Open folder|打开文件夹)$/ })
      .click();
    const id = await chosenSessionId(app);
    return {
      page,
      id,
      call: <T>(method: string, args: object = {}) => desktopCall<T>(page, id, method, args),
    };
  };
  try {
    const first = await open();
    const create = (prefix: string) =>
      first.call<NamingPreset>('naming.edit', {
        action: 'create',
        name: prefix,
        prefix,
        nextNumber: 39,
        operationId: 'create-' + prefix,
      });
    const words = await create('WORDS');
    const story = await create('STORY');
    await stubFolderDialog(app, source);
    const candidateId = await first.page.evaluate(async (id) => {
      const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> }).jieyuDesktop;
      const picked = await host.chooseProjectAsset(id);
      if ('cancelled' in picked) throw Error('unexpected cancellation');
      return picked.candidateId;
    }, first.id);
    const { displayName, ...naming } = await first.call<ReturnType<typeof previewPresetImport>>(
      'naming.preview',
      { candidateId, presetId: story.id, description: 'Three Children' },
    );
    expect(displayName).toBe('story0039_three_children.txt');
    const input = {
      candidateId,
      naming,
      choice: { kind: 'new', information: { displayName } },
      association: null,
      operationId: 'consume',
    };
    const saved = await first.call<AssetSnapshot>('assets.import', input);
    expect(await first.call('assets.import', input)).toEqual(saved);
    await app.close();
    app = await launch('preset-reopen', profile);
    const page = await app.firstWindow();
    const id = await restoreStartupSession(page);
    const rows = await desktopCall<NamingPreset[]>(page, id, 'naming.list', {});
    expect(rows).toEqual([{ ...story, nextNumber: 40, usedHigh: 39, revision: 2 }, words]);
    expect(await desktopCall(page, id, 'assets.get', { assetId: saved.asset.id })).toMatchObject({
      asset: { id: saved.asset.id, display_name: displayName },
    });
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});
