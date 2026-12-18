// @vitest-environment node
import { expect, it } from 'vitest';
// @ts-expect-error — Node guard module does not ship declarations.
import { differences, inventory, retiredFields } from './check-desktop-people-fields.mjs';

it('withdraws all legacy allowances when the project format changes', () => {
  const counts = inventory();
  expect(differences(50, counts)).toEqual([]);
  expect(differences(50, { ...counts, 'src/db/desktop/new.ts': 1 })).toHaveLength(1);
  expect(differences(51, counts)).toHaveLength(Object.keys(counts).length);
  expect(differences(51, {})).toEqual([]);
});

it('catches old storage, RPC, history and menu fields while preserving unrelated role and label uses', () => {
  const file = 'src/db/desktop/example.ts';
  for (const snippet of [
    'SELECT s.role FROM speakers s',
    'UPDATE speakers SET role=?',
    'SELECT s.language_ids_json FROM speakers s',
    'snapshot.addressee',
    'speaker.languageIds',
    'addressee.assign(name)',
    'function speakerPatch(input) {\n return input.role;\n}',
  ])
    expect(retiredFields(file, snippet)).toBeGreaterThan(0);
  expect(
    retiredFields(
      file,
      "SELECT role FROM project_roles; t(locale,'workspace.annotation.addressee')",
    ),
  ).toBe(0);
});
