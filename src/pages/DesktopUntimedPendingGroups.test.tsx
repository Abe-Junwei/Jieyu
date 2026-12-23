/** @vitest-environment jsdom */
import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DesktopUntimedPendingGroups } from './DesktopUntimedPendingGroups';
import { caretFrom } from './desktopTranscriptionSplitContext';
import { groupUntimedUnits } from './desktopUntimedGroups';
import type { LayerCardRef } from './DesktopTranscriptionLayerRows';

afterEach(cleanup);
const units = [
  { id: 'aligned', text: 'aligned body', startTime: 0, endTime: 1, timed: true },
  { id: 'pending', text: 'pending body', startTime: 1, endTime: 50, timed: false },
  { id: 'later', text: 'later body', startTime: 50, endTime: 100, timed: false },
];
it('keeps every untimed unit off the media axis at any zoom without changing stored spans', () => {
  const before = structuredClone(units);
  expect(
    groupUntimedUnits(units, 1, true).flatMap((group) => group.units.map((unit) => unit.id)),
  ).toEqual(['pending', 'later']);
  expect(
    groupUntimedUnits(units, 100, true).flatMap((group) => group.units.map((unit) => unit.id)),
  ).toEqual(['pending', 'later']);
  expect(units).toEqual(before);
  expect(groupUntimedUnits(units.slice(1), 100, false)).toEqual([]);
});
it('shows one assignment action and preserves the host index and related text draft identity', () => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  const openForm = vi.fn();
  function Harness() {
    const [editing, setEditing] = useState<LayerCardRef | null>(null);
    const [draft, setDraft] = useState<{ unitId: string; text: string } | null>(null);
    return (
      <>
        <DesktopUntimedPendingGroups
          locale="en-US"
          layerId="host"
          metadata={{
            items: () => [],
            paint: (id, layerId) => ({
              noteCount: 0,
              onNoteClick: () => {},
              ...(id === 'pending' && layerId === 'host'
                ? {
                    onOpenForm: openForm,
                    formRanges: [
                      {
                        id: 'keep-form',
                        start: 0,
                        end: 7,
                        side: 'actual',
                        selected: 'pending',
                        counterpart: 'unaligned',
                        needsReview: false,
                      },
                    ],
                  }
                : {}),
            }),
          }}
          groups={groupUntimedUnits(units, 100, true)}
          allUnits={units}
          layers={[
            {
              id: 'tr',
              name: { und: 'Translation' },
              tierType: 'symbolic-association',
              units: [{ id: 'pending', text: 'related translation', startMs: null, endMs: null }],
            },
          ]}
          selectedIds={['pending']}
          editing={editing}
          draft={draft}
          onPick={() => {}}
          onStartEdit={(card) => setEditing(card)}
          onStopEdit={() => setEditing(null)}
          onEdit={(unitId, text) => setDraft({ unitId, text })}
          onCommit={() => {}}
          onCompose={() => {}}
          onAssign={() => {}}
          onMenu={() => {}}
        />
        <output>
          {draft?.unitId}: {draft?.text}
        </output>
      </>
    );
  }
  render(<Harness />);
  expect(screen.getAllByRole('button', { name: 'Assign time' })).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Assign time' }).closest('li')?.dataset.unitId).toBe(
    'pending',
  );
  expect(document.querySelector('.desktop-tx-alignment-list__head')).toBeNull();
  expect(screen.queryByText('aligned body')).toBeNull();
  expect(screen.getByText('02')).toBeTruthy();
  const pendingBody = screen.getByRole('button', { name: 'pending body' });
  const mark = pendingBody.querySelector('mark');
  expect(mark?.textContent).toBe('pending');
  fireEvent.click(mark!);
  expect(openForm).toHaveBeenCalledWith('keep-form');
  fireEvent.click(pendingBody);
  const hostEditor = screen.getByRole('textbox') as HTMLTextAreaElement;
  hostEditor.setSelectionRange(4, 4);
  expect(caretFrom(hostEditor)).toEqual({
    layerId: 'host',
    unitId: 'pending',
    index: 4,
    source: 'pending body',
  });
  fireEvent.keyDown(hostEditor, { key: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: 'related translation' }));
  const relatedEditor = screen.getByRole('textbox', { name: 'Translation' }) as HTMLTextAreaElement;
  relatedEditor.setSelectionRange(3, 3);
  expect(caretFrom(relatedEditor)).toEqual({
    layerId: 'tr',
    unitId: 'pending',
    index: 3,
    source: 'related translation',
  });
  fireEvent.change(screen.getByRole('textbox', { name: 'Translation' }), {
    target: { value: 'changed translation' },
  });
  expect(screen.getByRole('status').textContent).toBe('tr\u001fpending: changed translation');
  fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
  expect(screen.queryByRole('textbox')).toBeNull();
});

it('routes idle row events to current callbacks after a draft update', () => {
  const first = vi.fn(),
    next = vi.fn(),
    navigate = vi.fn();
  const props = {
    locale: 'en-US',
    layerId: 'host',
    groups: groupUntimedUnits(units, 10, true),
    selectedIds: [],
    draft: null,
    onPick: first,
    onEdit: vi.fn(),
    onCommit: vi.fn(),
    onCompose: vi.fn(),
    onMenu: vi.fn(),
  } as const;
  const view = render(<DesktopUntimedPendingGroups {...props} />);
  const button = screen.getByText('later body');
  view.rerender(
    <DesktopUntimedPendingGroups
      {...props}
      draft={{ unitId: 'pending', text: 'changed' }}
      onPick={next}
      navigation={() => ({ onKeyDownCapture: navigate })}
    />,
  );
  fireEvent.click(button);
  fireEvent.keyDown(button, { key: 'ArrowRight' });
  expect(first).not.toHaveBeenCalled();
  expect(next).toHaveBeenCalledWith(units[2], expect.anything());
  expect(navigate).toHaveBeenCalledOnce();
});
