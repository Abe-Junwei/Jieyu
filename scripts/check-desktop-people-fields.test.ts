// @vitest-environment node
import { expect, it } from 'vitest';
// @ts-expect-error — Node guard module does not ship declarations.
import * as guard from './check-desktop-people-fields.mjs';
// @ts-expect-error — Node inventory module does not ship declarations.
import * as audit from './lib/desktop-people-cutover.mjs';
const { describeFields, differences, inventory, retiredFields } = guard;
const files = inventory();
it('keeps the production sources free of retired fields', () => {
  expect(files).toEqual({});
  expect(differences(51, files)).toEqual([]);
  expect(
    differences(51, { 'src/db/desktop/new.ts': describeFields('new.ts', 'a.addressee') }),
  ).toHaveLength(1);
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

it('detects any regression in shared menu or timeline sources', () => {
  for (const file of [
    'src/pages/useSpeakerMenuSnapshot.ts',
    'src/components/TimelineAnnotationItem.tsx',
    'src/components/TimelineSegmentRecordMarks.tsx',
  ]) {
    expect(differences(51, { [file]: describeFields(file, 'unit.addressee') })).toHaveLength(1);
  }
  expect(files['src/utils/eafTierRole.ts']).toBeUndefined();
  expect(files['src/pages/annotation/saveAnnotationUnitMeta.ts']).toBeUndefined();
});
it('distinguishes equally sized regressions without pinning offsets', () => {
  const file = 'src/pages/useSpeakerMenuSnapshot.ts',
    source = 'speakers?.addressee';
  const found = describeFields(file, source);
  expect(describeFields(file, '\n' + source).signature).toBe(found.signature);
  const changed = describeFields(file, 'opened.speakers.addressee');
  expect(changed.count).toBe(found.count);
  expect(changed.signature).not.toBe(found.signature);
  for (const result of [found, changed])
    expect(differences(51, { [file]: result })).toHaveLength(1);
});
it('identifies a listener scrub on either side of an early return', () => {
  const file = 'src/db/desktop/projectExchange.ts',
    clear = 'row.addressee = null;',
    skip = 'if (row.analysis_graph_json === null) continue;';
  const first = describeFields(file, clear + '\n' + skip);
  const second = describeFields(file, skip + '\n' + clear);
  expect(first.signature).not.toBe(second.signature);
  for (const result of [first, second]) expect(differences(51, { [file]: result })).toHaveLength(1);
});

it('links live handlers to their registered branches including the separate recording policy', () => {
  const sources = audit.loadCutoverSources();
  const rows = audit.cutoverRoutes(sources);
  expect(rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        scenario: 'participants.save|edit|desktop:call',
        policy: 'undoable',
        calls: expect.stringContaining('saveParticipant'),
      }),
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
