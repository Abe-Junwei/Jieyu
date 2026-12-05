// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ModalToastHost, ToastPresentation } from './ToastPresentationContext';

it('keeps the single queue in the active stacking and focus scope across nested modals', () => {
  function View({ nested }: { nested: boolean }) {
    return (
      <ToastPresentation feedback={<span role="alert">Validation</span>}>
        <section data-testid="outer">
          <ModalToastHost />
        </section>
        {nested && (
          <section data-testid="inner">
            <ModalToastHost />
          </section>
        )}
      </ToastPresentation>
    );
  }
  const view = render(<View nested={false} />);
  expect(screen.getByTestId('outer')).toContainElement(screen.getByRole('alert'));
  view.rerender(<View nested />);
  expect(screen.getByTestId('inner')).toContainElement(screen.getByRole('alert'));
  expect(screen.getAllByRole('alert')).toHaveLength(1);
  view.rerender(<View nested={false} />);
  expect(screen.getByTestId('outer')).toContainElement(screen.getByRole('alert'));
  view.unmount();
});
