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
  restoreStartupSession,
  stubFolderDialog,
} from './project-flow.fixtures';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import type { SourceAlignment } from '../../src/db/desktop/manuscriptSourceAlignment';
import type { Manuscript } from '../../src/db/desktop/manuscripts';
import type { Unit } from '../../src/db/desktop/units';
import { dashboardEnabled } from './desktop-flags';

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
  const dashboard = dashboardEnabled;
  async function open(restarting = false) {
    const page = await app.firstWindow();
    await page.setViewportSize({ width: 1280, height: 900 });
    let session: string;
    if (dashboard && restarting) {
      session = await restoreStartupSession(page);
    } else {
      await stubFolderDialog(app, project);
      await rememberChosenSession(app);
      const start = dashboard ? page.locator('main') : page;
      await start.locator('main').getByRole('button', { name: /^(Open folder|Open project…)$/ }).click();
      session = await chosenSessionId(app);
    }
    const manuscripts = await desktopCall<Manuscript[]>(page, session, 'manuscripts.list', {});
    const clip = manuscripts.find((m) => m.title.und === 'Clip')!;
    if (dashboard) {
      await page.getByRole('button', { name: 'Clip', exact: true }).click();
    } else {
      await page.getByRole('link', { name: 'Transcription', exact: true }).click();
    }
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
    const [layer] = await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
      manuscriptId: id,
    });
    const readUnits = () =>
      desktopCall<Unit[]>(page, session, 'units.list', { layerId: layer!.id });
    const textSnapshot = async () =>
      (await readUnits()).map(({ id, text, draftText }) => ({ id, text, draftText }));
    // Resolve against the current window after reopening. The toast expires while IPC runs.
    const pendingToast = () =>
      page.locator('.transcription-toast').filter({ hasText: 'Pending alignment started.' });
    const before = await textSnapshot();
    expect(before.map(({ text }) => text)).toEqual(['one', 'two']);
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
    let trigger = page.getByRole('button', { name: 'Link new recording…' });
    await trigger.click();
    let picker = page.getByRole('dialog', { name: 'Link new recording…' });
    await expect(picker).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /version/i })).toHaveCount(0);
    await picker.getByRole('radio', { name: /Processed clip.wav/ }).check();
    await picker.getByRole('button', { name: 'Change transcription media' }).click();
    await expect(pendingToast()).toBeVisible();
    await expect.poll(pending).toMatchObject({
      targetAssetId: variant.asset.id,
      originalAssetId: original,
      offsetMs: 0,
    });
    await expect(pendingToast()).toHaveCount(0);
    const first = before[0]!;
    const card = page.locator(`.timeline-annotation[data-unit-id="${first.id}"]`).first();
    const editor = card.locator('.timeline-annotation-input');
    const bodyText = card.getByText(first.text, { exact: true });
    await bodyText.click({ position: { x: 12, y: 3 } });
    await expect(card).toHaveClass(/timeline-annotation-selected/, { timeout: 5_000 });
    if (!(await editor.isVisible())) await bodyText.click({ position: { x: 12, y: 3 } });
    await expect(editor).toHaveValue(first.text, { timeout: 5_000 });
    const editorBox = (await editor.boundingBox())!;
    const lineY = editorBox.y + editorBox.height / 2;
    const startX = editorBox.x + 2;
    expect(
      await editor.evaluate((field, point) => document.elementFromPoint(point.x, point.y) === field, {
        x: startX,
        y: lineY,
      }),
    ).toBe(true);
    await page.mouse.move(startX, lineY);
    await page.mouse.down();
    await page.mouse.move(editorBox.x + Math.min(34, editorBox.width - 2), lineY, { steps: 6 });
    await page.mouse.up();
    const selection = await editor.evaluate((element) => {
      const field = element as HTMLInputElement | HTMLTextAreaElement;
      return field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0);
    });
    expect(selection).not.toBe('');
    expect(first.text).toContain(selection);
    await expect(editor).toHaveValue(first.text);
    expect(await textSnapshot()).toEqual(before);
    expect((await pending())?.offsetMs).toBe(0);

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
    expect(await textSnapshot()).toEqual(before);
    await app.close();
    app = await launch('p2-workspace-cancel-reopen', profile);
    ({ page, session, id } = await open(true));
    await expect(
      page.locator(`.timeline-annotation[data-unit-id="${first.id}"]`).first(),
    ).toContainText(first.text);
    expect(await textSnapshot()).toEqual(before);
    expect(await pending()).toBeNull();

    trigger = page.getByRole('button', { name: 'Link new recording…' });
    picker = page.getByRole('dialog', { name: 'Link new recording…' });
    await trigger.click();
    await picker.getByRole('radio', { name: /take.wav/ }).check();
    await picker.getByRole('button', { name: 'Change transcription media' }).click();
    await expect(pendingToast()).toBeVisible();
    const bar = page.getByTestId('source-alignment-bar');
    await expect(bar).toBeVisible();
    await expect(bar).toBeFocused({ timeout: 5000 });
    await expect(bar.getByTestId('source-alignment-undo')).toBeDisabled();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await pending())?.offsetMs).toBe(20);
    await expect(pendingToast()).toHaveCount(0);
    const body = page.locator('.timeline-annotation-align-source').first();
    await body.click({ trial: true });
    const frame = (await body.boundingBox())!;
    const x = frame.x + frame.width / 2;
    const y = frame.y + frame.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    // Shift roughly one eighth of the 400 ms card, independent of the fitted zoom.
    await page.mouse.move(x + Math.max(4, Math.round(frame.width / 8)), y, { steps: 4 });
    await page.mouse.up();
    await expect
      .poll(async () => (await pending())?.offsetMs, { timeout: 5_000 })
      .toBeGreaterThan(20);
    const offset = (await pending())!.offsetMs;
    expect(offset).toBeLessThanOrEqual(200);
    await app.close();
    app = await launch('p2-workspace-reopen', profile);
    ({ page, session, id } = await open(true));
    await expect(page.getByTestId('source-alignment-offset')).toBeVisible();
    expect((await pending())?.offsetMs).toBe(offset);
    // On reopen the bar can precede the media duration. A new diagnosis resets the end check.
    await expect(page.getByTestId('source-alignment-offset')).toContainText(
      `+00:00.${String(offset).padStart(3, '0')}`,
    );
    await expect(page.getByTestId('source-alignment-chip-ok')).toBeVisible();
    const endCheck = page.getByTestId('source-alignment-end-check');
    await endCheck.check();
    await expect(endCheck).toBeChecked();
    const complete = page.getByTestId('source-alignment-complete');
    await expect(complete).toBeEnabled();
    await complete.click();
    await page.getByTestId('source-alignment-confirm-submit').click();
    await expect(page.getByTestId('source-alignment-bar')).toHaveCount(0);
    expect(await pending()).toBeNull();
    const units = await readUnits();
    expect(units.map((u) => [u.startMs, u.endMs])).toEqual([
      [offset, offset + 400],
      [offset + 400, offset + 800],
    ]);
  } finally {
    await app.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
