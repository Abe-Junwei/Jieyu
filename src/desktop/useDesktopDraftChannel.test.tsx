// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { useDesktopTextSaveStatus } from '../hooks/desktop/useDesktopTextSaveStatus';
import { useDesktopDraftGuard } from './useDesktopDraftGuard';
import { useDraftSelector, type DraftTextSource } from './useDesktopDraftChannel';

afterEach(cleanup);

function Editor({ source }: { source: DraftTextSource | undefined }) {
  const value = useDraftSelector(source, (draft) => draft?.text ?? '');
  return <input readOnly value={value} />;
}

function mount() {
  const staged: string[] = [],
    saved: string[] = [];
  let controller!: ReturnType<typeof useDesktopDraftGuard>;
  let renders = 0;
  let fail = false;
  function Workspace() {
    renders++;
    const status = useDesktopTextSaveStatus(async (draft) => {
      saved.push(draft.text);
      return fail ? 'failed' : 'saved';
    });
    const guard = useDesktopDraftGuard(
      status.save,
      {
        persist: async (row) => {
          staged.push(row.rawInput);
        },
        discard: async () => {},
      },
      undefined,
      false,
      true,
    );
    controller = guard;
    const outcome = useDraftSelector(guard.source, () => status.outcome(guard.draft));
    return (
      <>
        <Editor source={guard.source} />
        <output>{outcome ?? 'pending'}</output>
      </>
    );
  }
  render(<RouterProvider router={createMemoryRouter([{ path: '/', element: <Workspace /> }])} />);
  return {
    guard: () => controller,
    staged,
    saved,
    renders: () => renders,
    fail: (v: boolean) => {
      fail = v;
    },
  };
}

it('keeps IME text local, stages the latest structural draft and blocks leave before confirmation', async () => {
  const view = mount();
  const original = view.guard();
  const field = screen.getByRole('textbox');
  const before = view.renders();
  act(() => original.setComposing(true));
  for (const text of ['n', 'ni', 'ni hao']) {
    act(() => original.edit('layer/unit', text, 'old'));
    expect(screen.getByRole('textbox')).toBe(field);
    expect(field).toHaveValue(text);
  }
  expect(view.renders()).toBe(before);
  expect(view.staged).toEqual(['n', 'ni', 'ni hao']);
  expect(original.textBasis('layer/unit')).toBeUndefined();
  expect(await original.persistForStructure()).toBe(true);
  expect(view.staged.at(-1)).toBe('ni hao');
  expect(await original.commit()).toBe(false);
  expect(await original.flushForClose()).toBe('blocked');
  const go = vi.fn();
  act(() => original.leave(go));
  expect(view.guard().prompt).toEqual({ failed: false });
  expect(go).not.toHaveBeenCalled();
  expect(view.saved).toEqual([]);
  for (const name of ['leave', 'commit', 'textBasis', 'persistForStructure'] as const)
    expect(view.guard()[name]).toBe(original[name]);
  act(() => view.guard().stay());
  await act(async () => {
    original.edit('layer/unit', '你好', 'old');
    original.setComposing(false);
  });
  expect(view.saved).toEqual(['你好']);
  expect(view.guard().draft).toBeNull();
});

it('clears a stale failure on the next input and retries only the latest text', async () => {
  const view = mount();
  view.fail(true);
  act(() => view.guard().edit('u', 'A', 'old'));
  await act(async () => {
    await view.guard().commit();
  });
  expect(screen.getByRole('status')).toHaveTextContent('failed');
  act(() => view.guard().edit('u', 'B', 'old'));
  expect(screen.getByRole('status')).toHaveTextContent('pending');
  view.fail(false);
  await act(async () => {
    await view.guard().commit();
  });
  expect(view.saved).toEqual(['A', 'B']);
  expect(view.guard().draft).toBeNull();
});

it('keeps composing after briefly returning to the original text', async () => {
  const view = mount();
  const guard = view.guard();
  await act(async () => {
    guard.setComposing(true);
    guard.edit('layer/unit', 'n', '');
    guard.edit('layer/unit', '', '');
  });
  expect(guard.draft).toBeNull();
  act(() => guard.edit('layer/unit', 'ni', ''));
  await act(async () => {
    expect(await guard.flushForClose()).toBe('blocked');
  });
  expect(view.saved).toEqual([]);
  await act(async () => {
    guard.edit('layer/unit', '你', '');
    guard.setComposing(false);
  });
  expect(view.saved).toEqual(['你']);
});
