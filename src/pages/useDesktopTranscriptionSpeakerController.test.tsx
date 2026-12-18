/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../contexts/ToastContext';
import { useDesktopTranscriptionSpeakerController } from './useDesktopTranscriptionSpeakerController';
import { useSpeakerMenuSnapshot } from './useSpeakerMenuSnapshot';

afterEach(cleanup);

function Harness(props: {
  mixed?: boolean;
  version?: string;
  viewScope?: string;
  desktopCall: (sessionId: string, method: string, args: unknown) => Promise<unknown>;
}) {
  const speaker = useDesktopTranscriptionSpeakerController({
    locale: 'zh-CN',
    sessionId: 's',
    manuscriptId: 'm',
    viewScope: props.viewScope ?? 'v',
    desktopCall: props.desktopCall,
    selectedUnitIds: ['u'],
    speakers: [{ id: 'ada', updatedAt: 'v1', revisions: { name: 0 } }],
    layers: [
      { id: 'l', units: [{ id: 'u', speakerId: null, updatedAt: props.version ?? 't' }] },
      ...(props.mixed
        ? [
            {
              id: 'translation',
              units: [{ id: 'u', layerId: 'l', speakerId: 'other', updatedAt: 'later' }],
            },
          ]
        : []),
    ],
    refresh: async () => undefined,
  });
  return (
    <>
      {speaker.dialog}
      <button type="button" onClick={() => speaker.newSpeaker('u')}>
        create
      </button>
      <button type="button" onClick={() => speaker.assign('u', 'ada')}>
        assign
      </button>
    </>
  );
}

describe('useDesktopTranscriptionSpeakerController', () => {
  it('assigns a speaker without announcing that other segments were hidden', async () => {
    const desktopCall = vi.fn(async (_session: string, method: string) => {
      if (method === 'speakers.assign') return {};
      throw new Error(method);
    });
    render(
      <ToastProvider>
        <Harness desktopCall={desktopCall} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'assign' }));
    await screen.findByRole('button', { name: 'assign' });
    await vi.waitFor(() => expect(desktopCall).toHaveBeenCalled());
    expect(screen.queryByText(/已隐藏/)).toBeNull();
    expect(desktopCall.mock.calls.map((call) => call[1])).toEqual(['speakers.assign']);
  });

  it('rejects inconsistent versions of a shared segment before any write', async () => {
    const desktopCall = vi.fn();
    render(
      <ToastProvider>
        <Harness desktopCall={desktopCall} mixed />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('assign'));
    expect(await screen.findByText(/语段或人物信息已变化/)).toBeTruthy();
    expect(desktopCall).not.toHaveBeenCalled();
  });

  it('retains the opened menu actions until it is closed and reopened', () => {
    const action = (onAssign: () => void) => ({
      recent: [],
      rest: [],
      currentId: null,
      onAssign,
      onClear: vi.fn(),
    });
    const first = vi.fn(),
      latest = vi.fn();
    const menu = {};
    const { result, rerender } = renderHook(
      ({ menu, speakers }) => useSpeakerMenuSnapshot(menu, speakers),
      { initialProps: { menu, speakers: action(first) } },
    );
    rerender({ menu, speakers: action(latest) });
    result.current?.onAssign('ada');
    expect(first).toHaveBeenCalledWith('ada');
    expect(latest).not.toHaveBeenCalled();
    rerender({ menu: {}, speakers: action(latest) });
    result.current?.onAssign('ada');
    expect(latest).toHaveBeenCalledWith('ada');
  });

  it('keeps the original selection through a refresh and retry, then drops it on a view change', async () => {
    const attempts: unknown[] = [];
    const desktopCall = vi.fn(async (_session: string, method: string, args: unknown) => {
      if (method === 'units.inspectEdit') return { status: 'not-submitted' };
      if (method === 'speakers.createAndAssign') attempts.push(args);
      throw new Error('speaker assignment is stale');
    });
    const show = (version: string, viewScope = 'v') => (
      <ToastProvider>
        <Harness desktopCall={desktopCall} version={version} viewScope={viewScope} />
      </ToastProvider>
    );
    const { rerender } = render(show('first'));
    fireEvent.click(screen.getByText('create'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'New' } });
    rerender(show('next'));
    fireEvent.click(screen.getByRole('button', { name: /新建并指派/ }));
    expect(await screen.findByText(/语段或人物信息已变化/)).toBeTruthy();
    expect(attempts).toHaveLength(2);
    expect(attempts[0]).toEqual(
      expect.objectContaining({
        operationId: expect.any(String),
        name: 'New',
        unitIds: ['u'],
        assignmentBasis: expect.stringContaining('"first"'),
      }),
    );
    expect(attempts[1]).toEqual(attempts[0]);
    rerender(show('next', 'another'));
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
