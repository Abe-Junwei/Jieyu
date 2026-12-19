/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { participantMemory } from './participantMemory';
import { ProfileNavigation } from './ParticipantSegmentLink';
import { ParticipantMaterials } from './ParticipantMaterials';
afterEach(cleanup);
it('returns to the filtered page holding the originating manuscript even after rows move', () => {
  const memory = participantMemory();
  memory.material = { personId: 'p', role: 'addressed', type: 'manuscript', manuscriptId: '6' };
  const materials = Array.from({ length: 9 }, (_, index) => ({
    id: String(index),
    label: 'Item ' + index,
    kind: index === 0 ? 'video' : 'manuscript',
    roles: [],
    addressed: 0,
    spoken: 0,
    durationMs: 0,
  }));
  const detail = { id: 'p', durationMs: 0, materials };
  const { container } = render(
    <ProfileNavigation.Provider value={{ memory, sessionId: 's', leave: (go) => go() }}>
      <ParticipantMaterials detail={detail} />
    </ProfileNavigation.Provider>,
  );
  expect(container.querySelector('details')?.open).toBe(true);
  expect(container.querySelector('[role=tabpanel]')?.id).toBe('participant-material-manuscript');
  expect(screen.getByText('Item 6')).toBeTruthy();
  expect(screen.queryByText('Item 5')).toBeNull();
  expect(screen.queryByText('Item 0')).toBeNull();
});
