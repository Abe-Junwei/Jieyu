/** @vitest-environment jsdom */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { callDesktopFixture as callDesktopSession } from '../test/desktopLayerFixture';
import {
  closeDesktopSession,
  openDesktopSession,
  resetDesktopSessions,
} from '../db/desktop/projectSession';
import { ToastProvider } from '../contexts/ToastContext';
import { useDesktopTranscriptionMergeController } from './useDesktopTranscriptionMergeController';
import type { MergeSourceUnit } from './desktopTranscriptionMerge';
describe('merge receipt recovery', () => {
  const roots: string[] = [];
  afterEach(() => {
    cleanup();
    resetDesktopSessions();
    for (const root of roots) rmSync(root, { recursive: true, force: true });
    roots.length = 0;
  });

  it.each([true, false])(
    'only checks the receipt after a lost reply (submitted=%s)',
    async (submitted) => {
      cleanup();
      const dir = mkdtempSync(join(tmpdir(), 'jieyu-empty-merge-'));
      roots.push(dir);
      writeFileSync(join(dir, 'a.wav'), '');
      const { sessionId } = openDesktopSession(dir, [dir]);
      const call = (method: string, args: unknown = {}) =>
        callDesktopSession(sessionId, method as never, args as never);
      const media = call('media.create', { relpath: 'a.wav', sha256: 'aa', duration: 8 }) as {
        id: string;
      };
      const manuscript = call('manuscripts.create', {
        title: { und: '文稿' },
        mediaId: media.id,
      }) as { id: string };
      const layer = call('layers.create', {
        manuscriptId: manuscript.id,
        key: 'tx',
        name: { zh: '转写' },
        tierType: 'time-aligned',
        contentType: 'transcription',
      }) as { id: string };
      const left = call('units.create', {
        layerId: layer.id,
        startMs: 0,
        endMs: 1000,
        text: '甲',
      }) as MergeSourceUnit;
      const right = call('units.create', {
        layerId: layer.id,
        startMs: 1000,
        endMs: 2000,
        text: '乙',
      }) as MergeSourceUnit;
      let queries = 0,
        writes = 0;
      const desktopCall = async (id: string, method: string, args: unknown) => {
        if (method === 'units.merge' && ++writes === 1) {
          if (submitted) await callDesktopSession(id, method as never, args as never);
          throw new Error('lost reply');
        }
        if (method === 'units.inspectEdit' && ++queries <= 2) throw new Error('lost inspection');
        return callDesktopSession(id, method as never, args as never);
      };
      function Host() {
        const merge = useDesktopTranscriptionMergeController({
          locale: 'zh-CN',
          sessionId,
          units: [left, right],
          selectedUnitId: left.id,
          textLayerId: layer.id,
          textOf: (id) => (id === left.id ? '甲' : '乙'),
          prepareText: async () => true,
          desktopCall,
          reload: async () => undefined,
        });
        return (
          <div>
            <button type="button" onClick={() => void merge.ask(left.id)}>
              open
            </button>
            {merge.dialog}
          </div>
        );
      }

      render(
        <ToastProvider>
          <Host />
        </ToastProvider>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'open' }));
      const result = await screen.findByRole('textbox', { name: '合并后正式正文' });

      fireEvent.click(screen.getByRole('button', { name: '合并' }));

      const check = () => screen.getByRole('button', { name: '查询保存结果' });
      expect(await screen.findByRole('alert')).toHaveTextContent('暂时无法确认合并结果');
      expect(result).toHaveAttribute('readonly');
      expect(screen.getByRole('button', { name: '取消' })).toBeDisabled();
      fireEvent.click(check());
      await waitFor(() => expect(check()).toBeEnabled());
      expect(screen.getByRole('alert')).toHaveTextContent('暂时无法确认合并结果');
      fireEvent.click(check());
      if (!submitted) {
        await screen.findByText('合并未提交。请检查内容后重试。');
        expect(call('units.list', { layerId: layer.id })).toHaveLength(2);
        expect(result).not.toHaveAttribute('readonly');
        expect(writes).toBe(1);
        fireEvent.click(screen.getByRole('button', { name: '合并' }));
      }
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(writes).toBe(submitted ? 1 : 2);
      cleanup();
      closeDesktopSession(sessionId);
      const reopened = openDesktopSession(dir, [dir]);
      expect(
        callDesktopSession(
          reopened.sessionId,
          'units.list' as never,
          { layerId: layer.id } as never,
        ),
      ).toMatchObject([{ text: '甲 乙', startMs: 0, endMs: 2000 }]);
    },
  );
});
