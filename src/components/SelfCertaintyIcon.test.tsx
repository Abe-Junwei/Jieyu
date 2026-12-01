// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { SelfCertaintyIcon } from './SelfCertaintyIcon';

afterEach(cleanup);
it('keeps the complete Lucide ring geometry and accessible state labels', () => {
  const view = render(
    <SelfCertaintyIcon certainty="certain" ariaLabel="Certain" title="Certain" />,
  );
  expect(
    screen.getByRole('img', { name: 'Certain' }).querySelector('svg.lucide-circle-check circle'),
  ).toBeTruthy();
  view.rerender(
    <SelfCertaintyIcon certainty="uncertain" ariaLabel="Uncertain" title="Uncertain" />,
  );
  const uncertain = screen.getByRole('img', { name: 'Uncertain' });
  expect(uncertain.querySelectorAll('svg.lucide-circle-dashed-check path')).toHaveLength(9);
  expect(uncertain.textContent).toBe('');
  view.rerender(
    <SelfCertaintyIcon
      certainty="not_understood"
      ariaLabel="Not understood"
      title="Not understood"
    />,
  );
  expect(
    screen
      .getByRole('img', { name: 'Not understood' })
      .querySelector('svg.lucide-circle-question-mark circle'),
  ).toBeTruthy();
});
