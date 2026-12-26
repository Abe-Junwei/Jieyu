// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { LocaleProvider, preloadLocaleDictionary } from '../../i18n';
import { FormDisclosure, FormDisclosureState } from './FormDisclosure';

beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(cleanup);

function Harness({ store }: { store?: Map<string, boolean> | null }) {
  const [tick, setTick] = useState(0);
  return (
    <LocaleProvider locale="en-US">
      <FormDisclosureState.Provider value={store ?? null}>
        <button type="button" onClick={() => setTick((value) => value + 1)}>
          Rerender {tick}
        </button>
        <FormDisclosure title="Roles" initial={false}>
          <input name="object" />
        </FormDisclosure>
      </FormDisclosureState.Provider>
    </LocaleProvider>
  );
}

function toggle(details: HTMLDetailsElement, open: boolean) {
  details.open = open;
  fireEvent(details, new Event('toggle'));
}

it('keeps a manual open choice after the parent rerenders', () => {
  render(<Harness />);
  const details = screen.getByText('Roles').closest('details')!;
  expect(details.open).toBe(false);
  toggle(details, true);
  expect(details.open).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: /Rerender/ }));
  expect(details.open).toBe(true);
  expect(details.hasAttribute('open')).toBe(true);
});

it('restores the stored open choice after remounting', () => {
  const store = new Map<string, boolean>();
  const first = render(<Harness store={store} />);
  toggle(screen.getByText('Roles').closest('details')!, true);
  expect(store.get('Roles')).toBe(true);
  first.unmount();
  render(<Harness store={store} />);
  expect(screen.getByText('Roles').closest('details')!.open).toBe(true);
});
