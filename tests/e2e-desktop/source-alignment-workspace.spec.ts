import { sourceAlignmentFlagEnabled } from '../../src/desktop/sourceAlignmentFlag';
import { expect, test } from '@playwright/test';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  chosenSessionId,
  desktopCall,
  launch,
  rememberChosenSession,
  stubFolderDialog,
} from './project-flow.fixtures';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import type { SourceAlignment } from '../../src/db/desktop/manuscriptSourceAlignment';
import type { Manuscript } from '../../src/db/desktop/manuscripts';
import type { Unit } from '../../src/db/desktop/units';

test('P2 workspace links a different recording, saves each key, reopens and finishes at the shown offset', async () => {
  test.skip(
    !sourceAlignmentFlagEnabled(process.env.VITE_DESKTOP_SOURCE_ALIGNMENT_V1_ENABLED),
    'requires alignment flag',
  );
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-p2-workspace-'));
  const project = join(folder, 'project');
  const profile = join(folder, 'profile');
  cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, project, { recursive: true });
  rmSync(join(project, '.jieyu.lock'), { recursive: true, force: true });
  const processed = join(folder, 'Processed clip.wav');
  const bytes = readFileSync(join(project, 'clip.wav'));
  // A different audio payload with exactly the same sample count and timing.
  bytes[bytes.length - 1] = (bytes[bytes.length - 1] ?? 0) ^ 1;
  writeFileSync(processed, bytes);
  let app = await launch('p2-workspace', profile);
  async function open() {
    const page = await app.firstWindow();
    await stubFolderDialog(app, project);
    await rememberChosenSession(app);
    await page.getByRole('button', { name: /^(Open folder|Open project…)$/ }).click();
    const session = await chosenSessionId(app);
    const manuscripts = await desktopCall<Manuscript[]>(page, session, 'manuscripts.list', {});
    const clip = manuscripts.find((m) => m.title.und === 'Clip')!;
    await page.getByRole('link', { name: 'Transcription', exact: true }).click();
    await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
    return { page, session, id: clip.id };
  }
  try {
    let { page, session, id } = await open();
    const pending = () =>
      desktopCall<SourceAlignment | null>(page, session, 'manuscripts.readSourceAlignment', {
        manuscriptId: id,
      });
    const original = (await desktopCall<Manuscript[]>(page, session, 'manuscripts.list', {})).find(
      (manuscript) => manuscript.id === id,
    )!.assetId;
    await stubFolderDialog(app, processed);
    const variant = (await page.evaluate(async (sessionId) => {
      const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> }).jieyuDesktop;
      const candidate = await host.chooseProjectAsset(sessionId);
      if ('cancelled' in candidate) throw new Error('missing processed recording');
      return host.desktopCall(sessionId, 'assets.import', {
        candidateId: candidate.candidateId,
        operationId: crypto.randomUUID(),
        choice: { kind: 'new', information: { displayName: 'Processed clip.wav' } },
        association: null,
      });
    }, session)) as { asset: { id: string; media_id: string } };
    const trigger = page.getByRole('button', { name: 'Link new recording…' });
    await trigger.click();
    const picker = page.getByRole('dialog', { name: 'Link new recording…' });
    await expect(picker).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /version/i })).toHaveCount(0);
    await picker.getByRole('radio', { name: /Processed clip.wav/ }).check();
    await picker.getByRole('button', { name: 'Change transcription media' }).click();
    await expect.poll(pending).toMatchObject({
      targetAssetId: variant.asset.id,
      originalAssetId: original,
      offsetMs: 0,
    });
    await page.getByRole('button', { name: 'Cancel alignment', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm cancel', exact: true }).click();
    await expect.poll(pending).toBeNull();
    await expect
      .poll(
        async () =>
          (await desktopCall<Manuscript[]>(page, session, 'manuscripts.list', {})).find(
            (row) => row.id === id,
          )?.assetId,
      )
      .toBe(original);
    await trigger.click();
    await picker.getByRole('radio', { name: /take.wav/ }).check();
    await picker.getByRole('button', { name: 'Change transcription media' }).click();
    const bar = page.getByTestId('source-alignment-bar');
    await expect(bar).toBeVisible();
    await expect(bar.getByTestId('source-alignment-undo')).toBeDisabled();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await pending())?.offsetMs).toBe(20);
    await page
      .locator('.transcription-toast')
      .filter({ hasText: 'Pending alignment started.' })
      .locator('.transcription-toast-close')
      .click();
    const body = page.locator('.timeline-annotation-align-source').first();
    await body.click({ trial: true });
    const frame = (await body.boundingBox())!;
    const x = frame.x + frame.width / 2;
    const y = frame.y + frame.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 8, y, { steps: 4 });
    await page.mouse.up();
    await expect
      .poll(async () => (await pending())?.offsetMs, { timeout: 5_000 })
      .toBeGreaterThan(20);
    const offset = (await pending())!.offsetMs;
    await app.close();
    app = await launch('p2-workspace-reopen', profile);
    ({ page, session, id } = await open());
    await expect(page.getByTestId('source-alignment-offset')).toBeVisible();
    expect((await pending())?.offsetMs).toBe(offset);
    await page.getByTestId('source-alignment-end-check').check();
    await page.getByTestId('source-alignment-complete').click();
    await page.getByTestId('source-alignment-confirm-submit').click();
    await expect(page.getByTestId('source-alignment-bar')).toHaveCount(0);
    expect(await pending()).toBeNull();
    const layers = await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
      manuscriptId: id,
    });
    const units = await desktopCall<Unit[]>(page, session, 'units.list', {
      layerId: layers[0]!.id,
    });
    expect(units.map((u) => [u.startMs, u.endMs])).toEqual([
      [offset, offset + 400],
      [offset + 400, offset + 800],
    ]);
  } finally {
    await app.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
