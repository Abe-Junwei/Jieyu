// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { NamingPresetMenu } from './NamingPresetMenu';

beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(cleanup);

it('opens the manager without a file, dismisses only the active layer, and restores focus', async () => {
  const calls: string[] = [];
  const host = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true as const }),
    desktopMediaUrl: async () => ({ url: '' }),
    desktopCall: vi.fn(async (_session: string, method: string) => {
      calls.push(method);
      return [];
    }),
  };
  render(
    <LocaleProvider locale="en-US">
      <NamingPresetMenu host={host} sessionId="independent" disabled={false} />
    </LocaleProvider>,
  );
  const trigger = screen.getByRole('button', { name: 'More actions' });
  const toggle = () => {
    fireEvent.mouseDown(trigger);
    fireEvent.click(trigger);
  };
  toggle();
  expect(screen.getAllByRole('menuitem')).toHaveLength(1);
  toggle();
  expect(screen.queryByRole('menu')).toBeNull();
  toggle();
  fireEvent.mouseDown(document.body);
  expect(screen.queryByRole('menu')).toBeNull();
  toggle();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Manage naming presets…' }));
  await screen.findByText('No naming presets yet');
  const create = screen.getByRole('button', { name: 'New preset…' });
  fireEvent.click(create);
  const name = screen.getByRole('textbox', { name: 'Preset name' });
  fireEvent.change(name, { target: { value: 'Unsaved' } });
  fireEvent.keyDown(name, { key: 'Escape' });
  expect(screen.getByRole('dialog', { name: 'Manage naming presets' })).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'New preset…' }));
  fireEvent.click(screen.getByRole('presentation'));
  await waitFor(() => expect(document.activeElement).toBe(trigger));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(calls).toEqual(['naming.list']);
});
