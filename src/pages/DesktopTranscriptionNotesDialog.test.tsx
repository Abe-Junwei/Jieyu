/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ContentNote } from '../app/desktopProjectReadPageAccess';
import { DesktopTranscriptionNotesDialog } from './DesktopTranscriptionNotesDialog';
afterEach(cleanup);
const note: ContentNote = {
  id: 'n',
  anchorKind: 'unit',
  projectId: null,
  manuscriptId: 'm',
  layerId: null,
  unitId: 'u',
  unitTextId: null,
  tokenId: null,
  morphemeId: null,
  nodeId: null,
  view: 'waveform',
  content: { zh: '待确认' },
  category: null,
  provenance: null,
  attachment: 'active',
  createdAt: '2026-11-29T06:00:00Z',
  updatedAt: '2026-11-29T06:00:00Z',
};
const request = { unitIds: ['u'], index: 1, scopeLabel: '转写' };
it('collapses row actions, shows time and keeps the dialog open on menu Escape', async () => {
  const close = vi.fn();
  render(
    <DesktopTranscriptionNotesDialog
      locale="zh-CN"
      request={request}
      notes={[note]}
      onClose={close}
      onSave={vi.fn()}
    />,
  );
  expect(screen.queryByRole('button', { name: '编辑备注' })).toBeNull();
  expect(document.querySelector('.desktop-tx-notes__footer')).toBeNull();
  expect(screen.getByText(/创建于/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '备注操作' }));
  expect(screen.getByRole('menuitem', { name: '编辑备注' })).toBeTruthy();
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
  expect(screen.queryByRole('menu')).toBeNull();
  expect(close).not.toHaveBeenCalled();
});
it('keeps changed input when closing and preserves it after a failed save', async () => {
  const close = vi.fn(),
    save = vi.fn().mockRejectedValue(new Error('failed'));
  render(
    <DesktopTranscriptionNotesDialog
      locale="zh-CN"
      request={request}
      notes={[{ ...note, updatedAt: '2026-11-29T07:00:00Z' }]}
      onClose={close}
      onSave={save}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: '备注操作' }));
  fireEvent.click(screen.getByRole('menuitem', { name: '编辑备注' }));
  expect(screen.getByText(/创建于/)).toBeTruthy();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '修改后' } });
  fireEvent.click(screen.getByRole('button', { name: '关闭' }));
  expect(close).not.toHaveBeenCalled();
  expect(screen.getByRole('alert').textContent).toMatch(/尚未保存/);
  fireEvent.click(screen.getByRole('button', { name: '保存备注' }));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/保存失败/));
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('修改后');
  fireEvent.click(screen.getByRole('button', { name: '取消' }));
  expect(close).toHaveBeenCalledOnce();
});
