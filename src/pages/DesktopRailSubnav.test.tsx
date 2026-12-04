// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DesktopRailSubnav, DesktopRailSubnavSlotContext } from './DesktopRailSubnav';

const items = [
  { id: 'a', label: 'Timeline', icon: 'Rows3' as const },
  { id: 'b', label: 'Paired', icon: 'Columns2' as const },
];

describe('DesktopRailSubnav', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('marks current item and only selects other items', () => {
    const slot = document.createElement('div');
    document.body.appendChild(slot);
    const onSelect = vi.fn();
    render(
      <DesktopRailSubnavSlotContext.Provider value={slot}>
        <DesktopRailSubnav label="Views" items={items} current="a" onSelect={onSelect} />
      </DesktopRailSubnavSlotContext.Provider>,
    );
    expect(screen.getByRole('group', { name: 'Views' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Timeline' }).getAttribute('aria-current')).toBe('page');
    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }));
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Paired' }));
    expect(onSelect).toHaveBeenCalledWith('b');
  });

  it('renders nothing without a slot', () => {
    const { container } = render(<DesktopRailSubnav label="Views" items={items} current="a" onSelect={() => {}} />);
    expect(container.innerHTML).toBe('');
  });
});
