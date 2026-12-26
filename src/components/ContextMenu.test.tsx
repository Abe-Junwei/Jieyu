// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContextMenu } from './ContextMenu';

afterEach(() => {
  cleanup();
});

describe('ContextMenu', () => {
  it('closes a hovered submenu after leaving both panels, allowing the gap crossing', () => {
    vi.useFakeTimers();
    try {
      render(
        <ContextMenu
          x={0}
          y={0}
          onClose={vi.fn()}
          items={[{ label: '说话人', children: [{ label: '掌声' }] }]}
        />,
      );
      fireEvent.mouseEnter(screen.getByRole('menuitem', { name: /说话人/ }));
      fireEvent.mouseLeave(screen.getAllByRole('menu')[0]!);
      fireEvent.mouseEnter(screen.getAllByRole('menu')[1]!);
      act(() => {
        vi.advanceTimersByTime(300);
      });
      expect(screen.getAllByRole('menu')).toHaveLength(2);
      fireEvent.mouseLeave(screen.getAllByRole('menu')[1]!);
      act(() => {
        vi.advanceTimersByTime(300);
      });
      expect(screen.getAllByRole('menu')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
  it('marks selection-group items as menuitemradio with aria-checked', () => {
    render(
      <ContextMenu
        x={0}
        y={0}
        onClose={vi.fn()}
        items={[
          { label: '文稿 1', selectionState: 'selected', selectionVariant: 'check' },
          { label: '文稿 2', selectionState: 'unselected', selectionVariant: 'check' },
          { label: '新建文稿' },
        ]}
      />,
    );
    expect(screen.getByRole('menuitemradio', { name: '文稿 1' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    expect(screen.getByRole('menuitemradio', { name: '文稿 2' }).getAttribute('aria-checked')).toBe(
      'false',
    );
    expect(screen.getByRole('menuitem', { name: '新建文稿' }).getAttribute('role')).toBe(
      'menuitem',
    );
    expect(screen.getByRole('menuitem', { name: '新建文稿' }).hasAttribute('aria-checked')).toBe(
      false,
    );
  });

  it('renders fixed menu shell with clamped position and submenu structure', () => {
    const onClose = vi.fn();
    const onChange = vi.fn();

    render(
      <ContextMenu
        x={2}
        y={4}
        onClose={onClose}
        items={[
          {
            label: '导出',
            submenuClassName: 'context-menu-submenu-export',
            children: [
              {
                label: '查找项目',
                searchField: {
                  value: '词',
                  placeholder: '输入关键字',
                  onChange,
                },
              },
              {
                label: '删除导出项',
                danger: true,
                shortcut: 'Del',
                separatorBefore: true,
              },
            ],
          },
          {
            label: '当前方案',
            selectionState: 'selected',
            selectionVariant: 'check',
            meta: '已启用',
          },
        ]}
      />,
    );

    const rootMenu = screen.getAllByRole('menu')[0] as HTMLDivElement;
    const selectedItem = screen.getByRole('menuitemradio', { name: /当前方案/ });

    expect(rootMenu).toBeTruthy();
    expect(rootMenu.getAttribute('role')).toBe('menu');
    expect(rootMenu.style.position).toBe('fixed');
    expect(rootMenu.style.left).toBe('8px');
    expect(rootMenu.style.top).toBe('8px');
    expect(
      selectedItem.querySelector(
        '.context-menu-item-selection-check.context-menu-item-selection-selected',
      ),
    ).toBeTruthy();
    expect(selectedItem.querySelector('.context-menu-item-meta')?.textContent).toContain('已启用');

    fireEvent.mouseEnter(screen.getByRole('menuitem', { name: /^导出/ }));

    const submenu = document.querySelector(
      '.context-menu-submenu.context-menu-submenu-export',
    ) as HTMLDivElement;
    const searchInput = screen.getByRole('searchbox') as HTMLInputElement;
    const dangerItem = screen.getByRole('menuitem', { name: /删除导出项/ });

    expect(submenu).toBeTruthy();
    expect(submenu.style.position).toBe('fixed');
    expect(searchInput.value).toBe('词');
    expect(dangerItem.className).toContain('context-menu-danger');
    expect(dangerItem.className).toContain('context-menu-item-separator-before');

    fireEvent.change(searchInput, { target: { value: '短语' } });
    expect(onChange).toHaveBeenCalledWith('短语');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('supports nested submenus beyond one level', () => {
    const onLeafClick = vi.fn();
    const onClose = vi.fn();

    render(
      <ContextMenu
        x={40}
        y={24}
        onClose={onClose}
        items={[
          {
            label: '显示样式',
            children: [
              {
                label: '字体',
                children: [
                  {
                    label: '默认（13号）',
                    onClick: onLeafClick,
                  },
                ],
              },
            ],
          },
        ]}
      />,
    );

    fireEvent.mouseEnter(screen.getByRole('menuitem', { name: /^显示样式/ }));
    fireEvent.mouseEnter(screen.getByRole('menuitem', { name: /^字体/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: '默认（13号）' }));

    expect(onLeafClick).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders an inline search field without closing the menu', () => {
    const onClose = vi.fn();
    const onChange = vi.fn();

    render(
      <ContextMenu
        x={40}
        y={24}
        onClose={onClose}
        items={[
          {
            label: '字体',
            children: [
              {
                label: '查找字体',
                searchField: {
                  value: 'ping',
                  placeholder: '输入字体名',
                  onChange,
                },
              },
            ],
          },
        ]}
      />,
    );

    const fontMenuItems1 = screen.getAllByRole('menuitem', { name: /^字体/ });
    fireEvent.mouseEnter(fontMenuItems1[fontMenuItems1.length - 1]!);
    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: 'fang' } });

    expect(onChange).toHaveBeenCalledWith('fang');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('keeps the menu open for leaf items marked keepOpen', () => {
    const onClose = vi.fn();
    const onToggle = vi.fn();

    render(
      <ContextMenu
        x={40}
        y={24}
        onClose={onClose}
        items={[
          {
            label: '字体',
            children: [
              {
                label: '显示所有本地字体',
                keepOpen: true,
                onClick: onToggle,
              },
            ],
          },
        ]}
      />,
    );

    const fontMenuItems2 = screen.getAllByRole('menuitem', { name: /^字体/ });
    fireEvent.mouseEnter(fontMenuItems2[fontMenuItems2.length - 1]!);
    fireEvent.click(screen.getByRole('menuitem', { name: '显示所有本地字体' }));

    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('refreshes opened submenu content when items change', () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <ContextMenu
        x={40}
        y={24}
        onClose={onClose}
        items={[
          {
            label: '字体',
            children: [
              {
                label: '初始字体',
              },
            ],
          },
        ]}
      />,
    );

    const fontMenuItems3 = screen.getAllByRole('menuitem', { name: /^字体/ });
    fireEvent.mouseEnter(fontMenuItems3[fontMenuItems3.length - 1]!);
    expect(screen.getByRole('menuitem', { name: '初始字体' })).toBeTruthy();

    rerender(
      <ContextMenu
        x={40}
        y={24}
        onClose={onClose}
        items={[
          {
            label: '字体',
            children: [
              {
                label: '更新字体',
              },
            ],
          },
        ]}
      />,
    );

    expect(screen.queryByRole('menuitem', { name: '初始字体' })).toBeNull();
    expect(screen.getByRole('menuitem', { name: '更新字体' })).toBeTruthy();
  });
});

it('keeps a disabled reason readable and navigable without executing, then restores focus', () => {
  const trigger = document.createElement('button');
  document.body.append(trigger);
  trigger.focus();
  const run = vi.fn();
  const close = vi.fn();
  const view = render(
    <ContextMenu
      x={5}
      y={5}
      onClose={close}
      items={[
        { label: 'First', onClick: run },
        { label: 'Split', disabled: true, disabledReason: 'Select a single segment', onClick: run },
        { label: 'Last', onClick: run },
      ]}
    />,
  );
  expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'First' }));
  fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
  const split = screen.getByRole('menuitem', { name: 'Split' });
  expect(document.activeElement).toBe(split);
  expect(split.getAttribute('aria-disabled')).toBe('true');
  expect(split.getAttribute('aria-description')).toBe('Select a single segment');
  expect(split.hasAttribute('title')).toBe(false);
  expect(screen.getByText('Select a single segment').className).toBe('jieyu-icon-tip');
  expect(split.textContent).toBe('Split');
  fireEvent.click(split);
  expect(run).not.toHaveBeenCalled();
  fireEvent.keyDown(split, { key: 'End' });
  expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Last' }));
  fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
  expect(close).toHaveBeenCalledOnce();
  view.unmount();
  expect(document.activeElement).toBe(trigger);
  trigger.remove();
});

it('keeps a keyboard-opened submenu until the pointer actually moves', async () => {
  render(
    <ContextMenu
      x={5}
      y={5}
      onClose={vi.fn()}
      items={[
        { label: 'Forms', children: [{ label: 'Form child' }] },
        { label: 'People', children: [{ label: 'Person child' }] },
      ]}
    />,
  );
  const forms = screen.getByRole('menuitem', { name: 'Forms' });
  forms.focus();
  fireEvent.keyDown(forms, { key: 'ArrowRight' });
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Form child' })),
  );
  fireEvent.mouseEnter(screen.getByRole('menuitem', { name: 'People' }));
  expect(screen.getByRole('menuitem', { name: 'Form child' })).toBeTruthy();
  expect(screen.queryByRole('menuitem', { name: 'Person child' })).toBeNull();
  const people = screen.getByRole('menuitem', { name: 'People' });
  const move = (movementX: number) => fireEvent.mouseMove(people, { movementX, movementY: 0 });
  move(0);
  expect(screen.getByRole('menuitem', { name: 'Form child' })).toBeTruthy();
  move(4);
  expect(screen.getByRole('menuitem', { name: 'Person child' })).toBeTruthy();
});

it('opens submenus with the keyboard and Escape returns to the parent before closing', async () => {
  const close = vi.fn();
  render(
    <ContextMenu
      x={5}
      y={5}
      onClose={close}
      items={[{ label: 'Parent', children: [{ label: 'Child' }] }]}
    />,
  );
  const parent = screen.getByRole('menuitem', { name: 'Parent' });
  fireEvent.keyDown(parent, { key: 'ArrowRight' });
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Child' })),
  );
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(close).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(parent);
  expect(screen.getAllByRole('menu')).toHaveLength(1);
  fireEvent.keyDown(parent, { key: 'Escape' });
  expect(close).toHaveBeenCalledOnce();
});
