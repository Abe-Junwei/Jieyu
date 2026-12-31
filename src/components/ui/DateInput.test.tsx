// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { LocaleProvider, preloadLocaleDictionary } from '../../i18n';
import { DateInput } from './DateInput';
beforeAll(async () => {
  await preloadLocaleDictionary('zh-CN');
});
afterEach(cleanup);
function Demo({
  initial = '1987',
  precision = 'capture',
}: {
  initial?: string;
  precision?: 'capture' | 'year';
}) {
  const [value, set] = useState(initial);
  return (
    <LocaleProvider locale="zh-CN">
      <DateInput precision={precision} label="日期" value={value} onChange={set} />
    </LocaleProvider>
  );
}
it('retains precision across selection, cancellation and clearing', () => {
  render(<Demo />);
  const input = screen.getByRole('textbox');
  const open = () => fireEvent.click(screen.getByRole('button', { name: '选择日期' }));
  open();
  fireEvent.click(screen.getByText('1988'));
  expect(input).toHaveValue('1988');
  open();
  fireEvent.click(screen.getByText('年月'));
  fireEvent.click(screen.getByText('6月'));
  expect(input).toHaveValue('1988-06');
  open();
  fireEvent.click(screen.getByText('年月日'));
  fireEvent.click(screen.getByText('15'));
  expect(input).toHaveValue('1988-06-15');
  input.focus();
  fireEvent.keyDown(input, { key: 'ArrowDown', altKey: true });
  fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(input).toHaveValue('1988-06-15');
  expect(input).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: '清空日期' }));
  expect(input).toHaveValue('');
});

it.each(['', '1987', '1987-06', '2025-02-29'])(
  'does not commit a fallback date for "%s"',
  (initial) => {
    render(<Demo initial={initial} />);
    const input = screen.getByRole('textbox');
    fireEvent.keyDown(input, { key: 'ArrowDown', altKey: true });
    if (initial === '1987' || initial === '1987-06') fireEvent.click(screen.getByText('年月日'));
    for (const key of ['Enter', ' ']) {
      fireEvent.keyDown(document.activeElement!, { key });
      expect(input).toHaveValue(initial);
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    }
    if (initial === '1987') {
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
      fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
      expect(input).toHaveValue('1987-01-02');
    }
  },
);
it.each(['1', '98', '987', '2025'])(
  'keeps observation year %s across keyboard confirmation',
  (initial) => {
    render(<Demo initial={initial} precision="year" />);
    const input = screen.getByRole('textbox');
    fireEvent.keyDown(input, { key: 'ArrowDown', altKey: true });
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
    expect(input).toHaveValue(initial.padStart(4, '0'));
    expect(screen.queryByRole('dialog')).toBeNull();
  },
);

it('does not confirm a page change until an arrow selects a cell', () => {
  render(<Demo />);
  const input = screen.getByRole('textbox');
  fireEvent.keyDown(input, { key: 'ArrowDown', altKey: true });
  const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
  press('PageDown');
  press('Enter');
  expect(input).toHaveValue('1987');
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  press('ArrowRight');
  press('Enter');
  expect(input).toHaveValue('1998');
});

it('restores the last explicitly selected month after switching precision and commits the highlighted cell', () => {
  render(<Demo initial="1985-06" />);
  const input = screen.getByRole('textbox');
  fireEvent.keyDown(input, { key: 'ArrowDown', altKey: true });
  fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
  fireEvent.click(screen.getByText('年份'));
  fireEvent.click(screen.getByText('年月'));
  expect(screen.getByText('7月').closest('td')).toHaveClass('rc-picker-cell-selected');
  fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
  expect(input).toHaveValue('1985-07');
});

it('does not promote a selected year to a month or a selected month to a day', () => {
  render(<Demo />);
  const input = screen.getByRole('textbox');
  fireEvent.keyDown(input, { key: 'ArrowDown', altKey: true });
  fireEvent.click(screen.getByText('年月'));
  fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
  expect(input).toHaveValue('1987');
  fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
  fireEvent.click(screen.getByText('年月日'));
  fireEvent.keyDown(document.activeElement!, { key: ' ' });
  expect(input).toHaveValue('1987');
  fireEvent.click(screen.getByText('年月'));
  fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
  expect(input).toHaveValue('1987-02');
});

it('keeps the first valid survey year selected when clicking the disabled year zero', () => {
  render(<Demo initial="1" precision="year" />);
  const input = screen.getByRole('textbox');
  fireEvent.keyDown(input, { key: 'ArrowDown', altKey: true });
  const zero = screen.getByText('0000').closest('td')!;
  expect(zero).toHaveClass('rc-picker-cell-disabled');
  fireEvent.click(zero);
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
  expect(input).toHaveValue('0001');
});
