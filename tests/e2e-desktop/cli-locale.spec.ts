import { test, expect } from '@playwright/test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { launch } from './project-flow.fixtures';

test('CLI locale mirrors renderer preference across desktop restarts', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'cli-locale-'));
  const read = () => readFileSync(join(profile, 'cli-locale'), 'utf8');
  try {
    for (const locale of ['en-US', 'zh-CN'] as const) {
      const app = await launch('cli-locale', profile, undefined, undefined, 'en-US');
      try {
        const page = await app.firstWindow();
        await expect(page.getByRole('main')).toBeVisible();
        await expect.poll(read).toBe(locale);
        if (locale === 'en-US')
          await page.evaluate(() => localStorage.setItem('jieyu.locale', 'zh-CN'));
      } finally {
        await app.close();
      }
      expect(read()).toBe(locale);
    }
  } finally {
    rmSync(profile, { recursive: true, force: true });
  }
});
