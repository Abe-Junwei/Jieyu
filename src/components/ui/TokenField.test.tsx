// @vitest-environment jsdom
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { afterEach, beforeAll, it, expect, vi } from 'vitest';
import { LocaleProvider, preloadLocaleDictionary } from '../../i18n';
import { TokenField } from './TokenField';
beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(cleanup);
function setup(initial = 'River') {
  const change = vi.fn();
  render(
    <LocaleProvider locale="en-US">
      <form>
        <TokenField
          label="Names"
          name="names"
          initial={[{ key: 'stable', text: initial }]}
          onValue={change}
        />
      </form>
    </LocaleProvider>,
  );
  const input = screen.getByRole('textbox', { name: 'Names' }) as HTMLTextAreaElement;
  const read = () => JSON.parse(String(new FormData(input.form!).get('names'))) as string[];
  const type = (value: string) => fireEvent.change(input, { target: { value } });
  const press = (key: string) => fireEvent.keyDown(input, { key });
  const paste = (text: string) =>
    fireEvent.paste(input, { clipboardData: { getData: () => text } });
  return { input, read, change, type, press, paste };
}
it('projects pending edits into form data and preserves the original key', () => {
  const { input, read, change, type, press } = setup();
  fireEvent.click(screen.getByText('River'));
  type('水系 / a\u0303');
  expect(change).toHaveBeenLastCalledWith([{ key: 'stable', text: '水系 / a\u0303' }]);
  expect(read()).toEqual(['水系 / a\u0303']);
  press('Escape');
  expect(read()).toEqual(['River']);
  type('山地、东岸 / ŋ');
  press('Enter');
  expect(input).toHaveValue('');
  expect(read()).toEqual(['River', '山地、东岸 / ŋ']);
  type('pending');
  expect(read()).toEqual(['River', '山地、东岸 / ŋ', 'pending']);
  fireEvent.blur(input);
  expect(input).toHaveValue('');
  expect(screen.getByText('pending')).toBeVisible();
});
it('keeps punctuation, splits pasted lines and navigates without deleting on the first backspace', () => {
  const { input, read, paste, press } = setup();
  expect(paste('one, two、three')).toBe(true);
  paste('one, two、three\r\n \nŋa\u0300\n四');
  expect(read()).toEqual(['River', 'one, two、three', 'ŋa\u0300', '四']);
  press('Backspace');
  expect(read()).toContain('四');
  fireEvent.keyDown(input, { key: 'Backspace', repeat: true });
  expect(read()).toContain('四');
  press('ArrowLeft');
  press('ArrowRight');
  press('Backspace');
  expect(read()).toEqual(['River', 'one, two、three', 'ŋa\u0300']);
  press('ArrowLeft');
  press('Enter');
  expect(input).toHaveValue('ŋa\u0300');
});
it('ignores candidate selection, same-key composition completion, and keyCode 229', () => {
  const { input, type, press, read } = setup();
  fireEvent.compositionStart(input);
  type('河畔');
  press('Enter');
  fireEvent.compositionEnd(input);
  press('Enter');
  expect(input).toHaveValue('河畔');
  fireEvent.keyUp(input, { key: 'Enter' });
  press('Enter');
  expect(input).toHaveValue('');
  fireEvent.keyDown(input, { key: 'Backspace', keyCode: 229 });
  press('Backspace');
  expect(read()).toEqual(['River', '河畔']);
});

it('preserves existing multiline tokens while editing and uses visible selection offsets on paste', () => {
  const { input, read, type, press, paste } = setup('北岸\n南岸');
  fireEvent.click(screen.getByRole('button', { name: /Edit 北岸/ }));
  expect(input.value).toBe('北岸\n南岸');
  type(input.value + '村');
  press('Enter');
  expect(read()).toEqual(['北岸\n南岸村']);
  fireEvent.click(screen.getByRole('button', { name: /Edit 北岸/ }));
  input.select();
  paste('甲\n乙');
  expect(read()).toEqual(['甲', '乙']);
});
