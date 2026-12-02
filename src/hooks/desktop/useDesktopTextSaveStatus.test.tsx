// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { useDesktopTextSaveStatus } from './useDesktopTextSaveStatus';
import type { TextSaveResult } from '../../desktop/desktopTextDraft';
afterEach(cleanup);

it('reads the actual result and does not attach a failed save to newer input', async () => {
  let next: TextSaveResult = 'failed';
  const { result } = renderHook(() => useDesktopTextSaveStatus(async () => next));
  const draft = { unitId: 'u', text: 'first' };
  expect(result.current.outcome(draft)).toBeUndefined();
  await act(async () => {
    expect(await result.current.save(draft, 'op1')).toBe('failed');
  });
  expect(result.current.outcome(draft)).toBe('failed');
  expect(result.current.outcome({ ...draft, text: 'second' })).toBeUndefined();
  next = 'saved';
  await act(async () => {
    await result.current.save(draft, 'op2');
  });
  expect(result.current.outcome(draft)).toBe('saved');
  expect(result.current.outcome(null)).toBeUndefined();
});

it('keeps unknown and refresh failures distinct and keeps rejected writes unconfirmed', async () => {
  let next: TextSaveResult | Error = 'unknown';
  const { result } = renderHook(() =>
    useDesktopTextSaveStatus(async () => {
      if (next instanceof Error) throw next;
      return next;
    }),
  );
  const draft = { unitId: 'u', text: 'first' };
  for (const outcome of ['unknown', 'refresh-failed', new Error('disk')] as const) {
    next = outcome;
    await act(async () => {
      await result.current.save(draft, 'op');
    });
    expect(result.current.outcome(draft)).toBe(outcome instanceof Error ? 'unknown' : outcome);
  }
});
