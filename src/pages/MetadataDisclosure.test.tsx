// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { FormDisclosureState } from '../components/ui/FormDisclosure';
import { MetadataDisclosure } from './MetadataDisclosure';
beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});
function show(
  page: 'asset' | 'manuscript',
  initial = true,
  parent: Map<string, boolean> | null = null,
) {
  render(
    <LocaleProvider locale="en-US">
      <FormDisclosureState.Provider value={parent}>
        <MetadataDisclosure page={page} group="participants" title="People" initial={initial}>
          <input />
        </MetadataDisclosure>
      </FormDisclosureState.Provider>
    </LocaleProvider>,
  );
  return screen.getByText('People').closest('details')!;
}
it('shares manual choices across records of the same page only, ignoring automatic error expansion', () => {
  const first = show('asset');
  expect(first.open).toBe(true);
  first.querySelector('input')!.focus();
  fireEvent.click(first.querySelector('summary')!);
  expect(first.open).toBe(false);
  expect(first.querySelector('summary')).toHaveFocus();
  cleanup();
  expect(show('manuscript').open).toBe(true);
  cleanup();
  const next = show('asset');
  expect(next.open).toBe(false);
  next.open = true;
  fireEvent(next, new Event('toggle'));
  cleanup();
  expect(show('asset').open).toBe(false);
});
it('uses defaults for malformed preferences and works without local storage', () => {
  localStorage.setItem('jieyu-metadata-asset-participants', 'bad');
  expect(show('asset', false).open).toBe(false);
  cleanup();
  for (const key of ['getItem', 'setItem'] as const)
    vi.spyOn(Storage.prototype, key).mockImplementation(() => {
      throw new Error('Unavailable');
    });
  const details = show('asset', false);
  fireEvent.click(screen.getByText('People'));
  expect(details.open).toBe(true);
});

it('keeps nested transcript dialogs independent from the project directory cache', () => {
  const parent = new Map([['People', true]]);
  localStorage.setItem('jieyu-metadata-manuscript-participants', '0');
  const nested = show('manuscript', true, parent);
  expect(nested.open).toBe(false);
  parent.set('People', false);
  nested.open = true;
  fireEvent(nested, new Event('toggle'));
  expect(parent.get('People')).toBe(false);
  cleanup();
  expect(show('manuscript', true, parent).open).toBe(false);
});
