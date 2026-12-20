/** @vitest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../contexts/ToastContext';
import { useDesktopTranscriptionSpeakerController } from './useDesktopTranscriptionSpeakerController';

function Harness(props: {
  desktopCall: (sessionId: string, method: string, args: unknown) => Promise<unknown>;
}) {
  const speaker = useDesktopTranscriptionSpeakerController({
    locale: 'zh-CN',
    sessionId: 's',
    manuscriptId: 'm',
    desktopCall: props.desktopCall,
    selectedUnitIds: ['u'],
    layers: [{ units: [{ id: 'u', speakerId: null, updatedAt: 't' }] }],
    refresh: async () => undefined,
  });
  return (
    <button type="button" onClick={() => speaker.assign('u', 'ada')}>
      assign
    </button>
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
});
