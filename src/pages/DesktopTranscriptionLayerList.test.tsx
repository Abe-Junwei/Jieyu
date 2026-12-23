/**
 * @vitest-environment jsdom
 */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DesktopTranscriptionLayerList } from './DesktopTranscriptionLayerList';

const layer = {
  id: 'layer-1',
  name: { zh: '木雅语' },
  contentType: 'transcription',
  tierType: 'transcription' as string | undefined,
  contentCount: 0,
};

describe('DesktopTranscriptionLayerList', () => {
  afterEach(() => cleanup());

  it('soft-deletes an empty layer when asked', () => {
    const onDelete = vi.fn();
    render(
      <DesktopTranscriptionLayerList
        locale="zh-CN"
        layers={[layer]}
        links={[]}
        currentId="layer-1"
        error=""
        onSelect={vi.fn()}
        onRename={vi.fn()}
        onMove={vi.fn()}
        onDelete={onDelete}
        request={{ nonce: 1, layerId: 'layer-1', action: 'delete' }}
      />,
    );
    expect(onDelete).toHaveBeenCalledWith('layer-1', 'soft');
  });

  it('writes a rename when the field loses focus', () => {
    const onRename = vi.fn();
    render(
      <DesktopTranscriptionLayerList
        locale="zh-CN"
        layers={[layer]}
        links={[]}
        currentId={null}
        error=""
        onSelect={vi.fn()}
        onRename={onRename}
        onMove={vi.fn()}
        onDelete={vi.fn()}
        request={{ nonce: 1, layerId: 'layer-1', action: 'rename' }}
      />,
    );
    const field = screen.getByRole('textbox', { name: '改名' });
    fireEvent.change(field, { target: { value: '东部方言' } });
    fireEvent.blur(field);

    expect(onRename).toHaveBeenCalledWith('layer-1', { zh: '东部方言' });
    expect(screen.queryByRole('textbox', { name: '改名' })).toBeNull();
  });
});

describe('shared segments and deletion', () => {
  afterEach(cleanup);
  function open(id: string) {
    const onDelete = vi.fn();
    render(
      <DesktopTranscriptionLayerList
        locale="zh-CN"
        layers={[
          layer,
          {
            ...layer,
            id: 'b',
            name: { zh: '校订稿' },
            contentCount: 2,
            tierType: 'symbolic-association',
          },
        ]}
        links={[{ hostLayerId: layer.id, layerId: 'b', isPreferred: true, sortOrder: 1 }]}
        currentId={id}
        error=""
        onSelect={vi.fn()}
        onRename={vi.fn()}
        onMove={vi.fn()}
        onDelete={onDelete}
        request={{ nonce: 1, layerId: id, action: 'delete' }}
      />,
    );
    return onDelete;
  }
  it('only offers reversible removal for a spelling', () => {
    const remove = open('b');
    expect(screen.queryByText(/软删|彻底删除/)).toBeNull();
    expect(screen.getByText(/关闭项目前可撤销/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '删除' }));
    expect(remove.mock.calls).toEqual([['b', 'soft']]);
  });
  it('lists dependents without a destructive action', () => {
    const remove = open(layer.id);
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('校订稿');
    expect(screen.queryByRole('button', { name: '删除' })).toBeNull();
    expect(remove).not.toHaveBeenCalled();
  });
});

it('counts points and standalone drafts but not empty shared rows', async () => {
  const { layerContentCount } = await import('./DesktopTranscriptionSidePane');
  const unit = { layerId: 'host', textId: null };
  expect(layerContentCount({ id: 'l', units: [unit] })).toBe(0);
  expect(layerContentCount({ id: 'l', units: [{ ...unit, draftText: 'new' }] })).toBe(1);
  expect(layerContentCount({ id: 'l', units: [], points: [{}] })).toBe(1);
});
it('finds a dependent spelling through child and host links only once', async () => {
  const { layerDeletionImpact } = await import('./desktopTranscriptionLayerCommands');
  const child = { ...layer, id: 'child', parentId: layer.id };
  const spelling = { ...layer, id: 's', tierType: 'symbolic-association' };
  expect(
    layerDeletionImpact(
      layer.id,
      [layer, child, spelling],
      [
        { hostLayerId: child.id, layerId: 's' },
        { hostLayerId: layer.id, layerId: 'child' },
      ],
    ),
  ).toEqual({ childrenCount: 2, dependents: [spelling] });
});
