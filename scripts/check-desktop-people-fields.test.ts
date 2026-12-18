// @vitest-environment node
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
// @ts-expect-error — Node guard module does not ship declarations.
import * as guard from './check-desktop-people-fields.mjs';
// @ts-expect-error — Node inventory module does not ship declarations.
import * as audit from './lib/desktop-people-cutover.mjs';
const { describeFields, differences, inventory, retiredFields } = guard;
const files = inventory();
it('withdraws all legacy allowances when the project format changes', () => {
  const counts = files;
  expect(differences(50, counts)).toEqual([]);
  expect(
    differences(50, {
      ...counts,
      'src/db/desktop/new.ts': describeFields('new.ts', 'a.addressee'),
    }),
  ).toHaveLength(1);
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
    'speaker?.role',
    'row.speaker.role',
    'state.speakers[0].role',
    'input.speaker.revisions.languageIds',
    'const { role } = pkg.speaker',
    'speakers[0]?.languageIds',
    'speaker.revisions.role',
    "api.patchSpeaker(sid, {id, role: {value:'speaker'}})",
    "SELECT 'speaker', s.role FROM speakers s",
    "UPDATE speakers SET name='x', role=?",
    'speaker?.["languageIds"]',
    "speaker['role']",
    'const { languageIds: langs } = speaker',
    'UPDATE "speakers" SET "role"=?',
    'onSetAddressee(name)',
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

it('checks the menu snapshot and shared timeline outside Desktop-prefixed paths', () => {
  const found = files;
  for (const file of [
    'src/pages/useSpeakerMenuSnapshot.ts',
    'src/components/TimelineAnnotationItem.tsx',
    'src/components/TimelineSegmentRecordMarks.tsx',
  ])
    expect(found[file].count).toBeGreaterThan(0);
  expect(found['src/utils/eafTierRole.ts']).toBeUndefined();
  expect(found['src/pages/annotation/saveAnnotationUnitMeta.ts']).toBeUndefined();
});

it('rejects a changed use with the same count and reports current lines without pinning offsets', () => {
  const file = 'src/pages/useSpeakerMenuSnapshot.ts';
  const source = readFileSync(file, 'utf8');
  const found = files;
  const moved = describeFields(file, '\n' + source);
  expect(differences(50, { ...found, [file]: moved })).toEqual([]);
  const changed = describeFields(
    file,
    source.replace('speakers?.addressee', 'opened.speakers.addressee'),
  );
  expect(changed.count).toBe(found[file].count);
  expect(differences(50, { ...found, [file]: changed })).toEqual([
    expect.stringContaining(file + ':' + changed.lines.join(',')),
  ]);
});

it('detects moving the listener scrub after the early exit for units without graphs', () => {
  const file = 'src/db/desktop/projectExchange.ts';
  const source = readFileSync(file, 'utf8');
  const clear = 'row.addressee = null;',
    skip = 'if (row.analysis_graph_json === null) continue;';
  const changed = describeFields(
    file,
    source.replace(clear, skip).replace(skip + '\n    ' + skip, skip + '\n    ' + clear),
  );
  expect(changed.count).toBe(files[file].count);
  expect(differences(50, { ...files, [file]: changed })).toHaveLength(1);
});

it('links live handlers to their registered branches including the separate recording policy', () => {
  const sources = audit.loadCutoverSources();
  const rows = audit.cutoverRoutes(sources);
  expect(rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        scenario: 'recordings.transcribe|write|desktop:call',
        contract: 'undoable',
        policy: 'preserve',
        decision: 'D-recordings.transcribe.write',
      }),
      expect.objectContaining({
        scenario: 'exchange.importFile|annotation|desktop:call',
        policy: 'undoable',
        decision: 'D-exchange.importFile',
        calls: expect.stringContaining('importForeignFile'),
      }),
    ]),
  );
  const scenario = 'exchange.importFile|annotation|desktop:call';
  const m = sources.manifest;
  m.methods['exchange.importFile'] = m.methods['exchange.importFile'].filter(
    (s: string) => s !== scenario,
  );
  expect(() => audit.cutoverRoutes(sources)).toThrow('unlinked');
  m.methods['exchange.importFile'].push(scenario);
  delete m.cases[scenario].decisionId;
  expect(() => audit.cutoverRoutes(sources)).toThrow('missing history decision');
});
it('blocks unclassified methods and aliases to the current participant writers', () => {
  const sources = audit.loadCutoverSources();
  sources.policies['participants.assign'] = 'undoable';
  expect(() => audit.cutoverRoutes(sources)).toThrow('unclassified');
  delete sources.policies['participants.assign'];
  sources.handlers['units.rebind'] = { calls: 'withEditReceipt assignSpeaker' };
  expect(() => audit.cutoverRoutes(sources)).toThrow('unclassified');
  delete sources.handlers['units.rebind'];
  sources.handlers['speakers.assign'].writer = 'elsewhere';
  expect(() => audit.cutoverRoutes(sources)).toThrow('review cutover scenario');
});
