// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it } from 'vitest';
import { DesktopTabs } from './DesktopTabs';

afterEach(cleanup);

it('keeps one tab stop and skips disabled tabs at either end and in between', () => {
  function Example() {
    const [value, onChange] = useState('a');
    return (
      <DesktopTabs
        appearance="segmented"
        label="Sections"
        prefix="sections"
        value={value}
        onChange={onChange}
        items={['start', 'a', 'middle', 'b', 'end'].map((id) => ({
          id,
          label: id,
          disabled: id.length > 1,
        }))}
      />
    );
  }
  render(<Example />);
  screen.getByRole('tab', { name: 'a' }).focus();
  for (const [key, name] of [
    ['End', 'b'],
    ['ArrowRight', 'a'],
    ['ArrowRight', 'b'],
    ['Home', 'a'],
    ['ArrowLeft', 'b'],
  ] as const) {
    fireEvent.keyDown(document.activeElement!, { key });
    const selected = screen.getByRole('tab', { selected: true });
    expect(selected).toHaveFocus();
    expect(selected).toHaveAccessibleName(name);
    expect(screen.getAllByRole('tab').filter((tab) => tab.tabIndex === 0)).toEqual([selected]);
  }
});
