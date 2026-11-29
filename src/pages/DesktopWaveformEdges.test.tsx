/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DesktopWaveformEdges } from './DesktopWaveformEdges';

afterEach(cleanup);
it('shows a waveform segment note and opens it without moving the segment', () => {
  const open = vi.fn(),
    move = vi.fn();
  render(
    <DesktopWaveformEdges
      units={[{ id: 'a', startMs: 0, endMs: 1000 }]}
      preview={null}
      zoomPxPerSec={100}
      scrollLeftPx={0}
      selectedUnitId="a"
      selectedUnitIds={['a']}
      onEdge={vi.fn()}
      onMove={move}
      onContextMenu={vi.fn()}
      metadata={{ items: () => [], paint: () => ({ noteCount: 1, onNoteClick: open }) }}
    />,
  );
  const badge = screen.getByRole('button', { name: /1.*备注|1.*note/i });
  fireEvent.pointerDown(badge);
  fireEvent.click(badge);
  expect(open).toHaveBeenCalledOnce();
  expect(move).not.toHaveBeenCalled();
});
