// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { exitCopy } from './motionExit';

it('leaves an inert exit frame without live identities, form ownership or handlers', () => {
  const dialog = document.createElement('div');
  dialog.innerHTML =
    '<form role="dialog" id="edit"><button autofocus name="save" form="edit">Save</button></form>';
  let clicked = false;
  const button = dialog.querySelector('button')!;
  button.onclick = () => {
    clicked = true;
  };
  const copy = exitCopy(dialog)!;
  expect(copy.inert).toBe(true);
  expect(copy.getAttribute('aria-hidden')).toBe('true');
  expect(copy.querySelector('[id],[role],[form],[name],[autofocus]')).toBeNull();
  copy.querySelector('button')!.click();
  expect(clicked).toBe(false);
  expect(button.name).toBe('save');
  expect(dialog.querySelector('#edit')).toBeTruthy();
});

it.each([
  '<input type="password">',
  '<input type="file">',
  '<video></video>',
  '<img>',
  '<span></span>'.repeat(601),
])('omits media, private inputs and oversized frames %#', (html) => {
  const source = document.createElement('div');
  source.innerHTML = html;
  expect(exitCopy(source)).toBeUndefined();
});

it('keeps the live selection in the inert copy, including duplicate values and multiple selections', () => {
  const dialog = document.createElement('div');
  dialog.innerHTML =
    '<select><option>Project</option><option>Clip</option></select><select multiple><option value="same">One</option><option value="same">Two</option><option>Three</option></select>';
  const [scope, choices] = dialog.querySelectorAll('select');
  scope!.selectedIndex = 1;
  choices!.options[1]!.selected = true;
  choices!.options[2]!.selected = true;
  const copy = exitCopy(dialog)!;
  expect([...copy.querySelectorAll('option')].map((o) => o.selected)).toEqual([
    false,
    true,
    false,
    true,
    true,
  ]);
});
