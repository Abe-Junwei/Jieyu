import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { callDesktopFixture as call } from '../../test/desktopLayerFixture';
import {
  openDesktopSession,
  closeDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from './projectSession';
import { ensureProjectLanguage } from './catalog';
import type { UnitTextBasis } from './unitTextIdentity';
import type { TextLanguageState } from './textLanguageWrite';
import type { UnitTextDraft } from './textSave';
import {
  projectColumnNames,
  projectTableNames,
  assertCurrentProjectPayload,
} from './projectExchangePayload';
import { purgeManuscript } from './manuscriptPurge';
import {
  exportDesktopJyt,
  exportDesktopJym,
  exportDesktopManuscriptJyt,
  importDesktopJyt,
  importDesktopJym,
} from './projectExchange';
import { insertProjectPayload } from './projectExchangePayload';
import Database from 'better-sqlite3';
import { DESKTOP_PROJECT_SCHEMA_SQL } from './schema';
const roots: string[] = [];
afterEach(() => {
  resetDesktopSessions();
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots.length = 0;
});
function setup(body = 'ab cd') {
  const dir = mkdtempSync(join(tmpdir(), 'jieyu-languages-'));
  roots.push(dir);
  writeFileSync(join(dir, 'a.wav'), '');
  const { sessionId } = openDesktopSession(dir, [dir]);
  const media = call(sessionId, 'media.create', {
    relpath: 'a.wav',
    sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    duration: 3,
  }) as { id: string };
  const m = call(sessionId, 'manuscripts.create', {
    title: { und: 'Synthetic' },
    mediaId: media.id,
  }) as { id: string };
  const l = call(sessionId, 'layers.create', {
    manuscriptId: m.id,
    key: 'tx',
    name: { und: 'Text' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  const u = call(sessionId, 'units.create', {
    layerId: l.id,
    startMs: 0,
    endMs: 1000,
    text: body,
  }) as { id: string };
  const db = requireDesktopSession(sessionId).db;
  ensureProjectLanguage(db, {
    id: 'second-language',
    name: { und: 'Second' },
    sourceType: 'user-custom',
  });
  db.prepare('INSERT INTO layer_languages(layer_id,language_id,sort_order) VALUES(?,?,1)').run(
    l.id,
    'second-language',
  );
  for (const role of ['object', 'working'] as const)
    db.prepare(
      'INSERT OR IGNORE INTO project_languages(project_id,language_id,role,sort_order) SELECT id,?,?,1 FROM project',
    ).run('second-language', role);
  const languageId = (
    db.prepare('SELECT language_id FROM layers WHERE id=?').get(l.id) as { language_id: string }
  ).language_id;
  for (const role of ['object', 'working']) {
    db.prepare(
      'INSERT OR IGNORE INTO project_languages(project_id,language_id,role,sort_order) SELECT id,?,?,0 FROM project',
    ).run(languageId, role);
    db.prepare(
      'INSERT OR IGNORE INTO manuscript_languages(manuscript_id,language_id,role,sort_order) VALUES(?,?,?,0)',
    ).run(m.id, languageId, role);
  }
  const basis = () =>
    call(sessionId, 'units.prepareTextEdit', { unitId: u.id, textLayerId: l.id }) as UnitTextBasis;
  const state = () =>
    call(sessionId, 'units.language.get', { unitId: u.id, textLayerId: l.id }) as TextLanguageState;
  const mark = (
    start: number,
    end: number,
    languageId: string | null = 'second-language',
    operationId = crypto.randomUUID(),
  ) =>
    call(sessionId, 'units.language.mark', {
      unitId: u.id,
      textLayerId: l.id,
      basis: basis(),
      start,
      end,
      languageId,
      operationId,
    }) as TextLanguageState;
  return {
    dir,
    sessionId,
    db,
    unitId: u.id,
    layerId: l.id,
    manuscriptId: m.id,
    basis,
    state,
    mark,
  };
}
it('marks through the registered operation, replays receipt once, rejects stale forms, and reopens', () => {
  const s = setup();
  const before = s.basis();
  const input = {
    unitId: s.unitId,
    textLayerId: s.layerId,
    basis: before,
    start: 0,
    end: 2,
    languageId: 'second-language',
    operationId: 'mark-1',
  };
  const marked = call(s.sessionId, 'units.language.mark', input) as TextLanguageState;
  expect(marked.ranges).toMatchObject([
    { start: 0, end: 2, state: 'confirmed', languageId: 'second-language' },
  ]);
  expect(marked.basis.baseFormRevision).toBeGreaterThan(before.baseFormRevision);
  expect(call(s.sessionId, 'units.language.mark', input)).toEqual(marked);
  expect(s.basis().baseFormRevision).toBe(marked.basis.baseFormRevision);
  expect(() =>
    call(s.sessionId, 'units.language.mark', { ...input, operationId: 'mark-stale' }),
  ).toThrow('text language selection changed');
  closeDesktopSession(s.sessionId);
  const reopened = openDesktopSession(s.dir, [s.dir]);
  const loaded = call(reopened.sessionId, 'units.language.get', {
    unitId: s.unitId,
    textLayerId: s.layerId,
  }) as TextLanguageState;
  expect(loaded).toEqual(marked);
});
it('keeps identity on clear/undo/redo and refuses durable ABA drafts after reopen', () => {
  const s = setup('A');
  const old = s.basis();
  call(s.sessionId, 'units.putTextDraft', {
    unitId: s.unitId,
    textLayerId: s.layerId,
    ...old,
    rawInput: 'local',
  });
  // Explicit other writer is represented by the real text service; preserve draft for later review.
  s.db.prepare('UPDATE unit_texts SET body=? WHERE id=?').run('', old.baseTextId);
  s.db.prepare('UPDATE unit_texts SET body=? WHERE id=?').run('A', old.baseTextId);
  closeDesktopSession(s.sessionId);
  const { sessionId } = openDesktopSession(s.dir, [s.dir]);
  expect(() =>
    call(sessionId, 'units.updateText', {
      unitId: s.unitId,
      textLayerId: s.layerId,
      text: 'local',
      draftBasis: old,
      operationId: 'aba',
    }),
  ).toThrow('queued draft changed');
  expect(
    call(sessionId, 'units.readTextDraft', { unitId: s.unitId, textLayerId: s.layerId }),
  ).toMatchObject({ ...old, rawInput: 'local' });
  call(sessionId, 'units.discardTextDraft', { unitId: s.unitId, textLayerId: s.layerId });
  call(sessionId, 'units.updateText', { unitId: s.unitId, textLayerId: s.layerId, text: '' });
  const empty = call(sessionId, 'units.prepareTextEdit', {
    unitId: s.unitId,
    textLayerId: s.layerId,
  }) as UnitTextBasis;
  expect(empty.baseTextId).toBe(old.baseTextId);
  expect(empty.baseBody).toBe('');
  call(sessionId, 'units.undo', {});
  expect(
    (
      call(sessionId, 'units.prepareTextEdit', {
        unitId: s.unitId,
        textLayerId: s.layerId,
      }) as UnitTextBasis
    ).baseBody,
  ).toBe('A');
  call(sessionId, 'units.redo', {});
  expect(
    (
      call(sessionId, 'units.prepareTextEdit', {
        unitId: s.unitId,
        textLayerId: s.layerId,
      }) as UnitTextBasis
    ).baseTextId,
  ).toBe(old.baseTextId);
}, 15_000);
it('maps a cross-language replacement locally, preserves evidence and supports partial repair with history', () => {
  const s = setup();
  s.mark(0, 2);
  call(s.sessionId, 'units.updateText', { unitId: s.unitId, textLayerId: s.layerId, text: 'aXcd' });
  const pending = s.state();
  expect(pending.ranges.some((r) => r.state === 'pending')).toBe(true);
  const part = pending.ranges.find((r) => r.state === 'pending')!;
  expect(part.evidence.length).toBeGreaterThan(1);
  const after = s.mark(part.start, part.end);
  expect(after.ranges.every((r) => r.state === 'confirmed')).toBe(true);
  call(s.sessionId, 'units.undo', {});
  expect(s.state().ranges).toEqual(pending.ranges);
  call(s.sessionId, 'units.undo', {});
  expect(s.state().basis.baseBody).toBe('ab cd');
  expect(s.state().ranges).toMatchObject([{ start: 0, end: 2, state: 'confirmed' }]);
  call(s.sessionId, 'units.redo', {});
  expect(s.state().ranges).toEqual(pending.ranges);
});
it('restores exact submitted row revisions and a project counter above all rows without refreshing old drafts', () => {
  const s = setup();
  const basis = s.basis();
  call(s.sessionId, 'units.putTextDraft', {
    unitId: s.unitId,
    textLayerId: s.layerId,
    ...basis,
    rawInput: 'local',
  });
  s.mark(0, 2);
  s.db.prepare('UPDATE project SET form_revision=form_revision+10').run();
  const tables = Object.fromEntries(
    projectTableNames(s.db).map((name) => [
      name,
      s.db
        .prepare(`SELECT ${projectColumnNames(s.db, name).join(',')} FROM ${name}`)
        .all() as Record<string, unknown>[],
    ]),
  );
  const target = new Database(':memory:');
  target.exec('PRAGMA foreign_keys=ON');
  target.exec(DESKTOP_PROJECT_SCHEMA_SQL);
  try {
    insertProjectPayload(target, tables);
    expect(target.prepare('SELECT id,form_revision FROM unit_texts').all()).toEqual(
      s.db.prepare('SELECT id,form_revision FROM unit_texts').all(),
    );
    expect(target.prepare('SELECT form_revision FROM project').get()).toEqual(
      s.db.prepare('SELECT form_revision FROM project').get(),
    );
    const draft = call(s.sessionId, 'units.readTextDraft', {
      unitId: s.unitId,
      textLayerId: s.layerId,
    }) as UnitTextDraft;
    expect(draft.baseFormRevision).toBe(basis.baseFormRevision);
    expect(target.prepare('SELECT base_form_revision FROM unit_text_drafts').get()).toEqual({
      base_form_revision: basis.baseFormRevision,
    });
  } finally {
    target.close();
  }
});

it('splits and merges explicit ranges through real operations and restores their snapshots with fresh revisions', () => {
  const s = setup();
  s.mark(1, 4);
  const prior = s.state();
  const split = call(s.sessionId, 'units.split', {
    unitId: s.unitId,
    textLayerId: s.layerId,
    time: 500,
    cutIndex: 2,
    rawInput: 'ab cd',
    operationId: 'language-split',
  }) as { left: { id: string }; right: { id: string } };
  const read = (unitId: string) =>
    call(s.sessionId, 'units.language.get', {
      unitId,
      textLayerId: s.layerId,
    }) as TextLanguageState;
  expect(read(split.left.id).ranges).toMatchObject([
    { start: 1, end: 2, languageId: 'second-language' },
  ]);
  expect(read(split.right.id).ranges).toMatchObject([
    { start: 0, end: 2, languageId: 'second-language' },
  ]);
  const preview = call(s.sessionId, 'units.mergePreview', {
    keepId: split.left.id,
    removeId: split.right.id,
  }) as { baseline: string };
  call(s.sessionId, 'units.merge', {
    keepId: split.left.id,
    removeId: split.right.id,
    baseline: preview.baseline,
    operationId: 'language-merge',
  });
  call(s.sessionId, 'units.undo', {});
  expect(read(split.left.id).ranges).toMatchObject([{ start: 1, end: 2 }]);
  call(s.sessionId, 'units.undo', {});
  expect(s.state().ranges).toEqual(prior.ranges);
  expect(s.basis().baseFormRevision).toBeGreaterThan(prior.basis.baseFormRevision);
  expect(() =>
    call(s.sessionId, 'units.language.mark', {
      unitId: s.unitId,
      textLayerId: s.layerId,
      basis: prior.basis,
      start: 1,
      end: 4,
      languageId: null,
      operationId: 'old-split-request',
    }),
  ).toThrow('text language selection changed');
});

it('does not count pure prepared host slots as content and restores their old ID with a new revision', () => {
  const s = setup();
  const other = call(s.sessionId, 'layers.create', {
    manuscriptId: s.manuscriptId,
    key: 'other',
    name: { und: 'Other' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  const linked = call(s.sessionId, 'layers.create', {
    manuscriptId: s.manuscriptId,
    key: 'translation',
    name: { und: 'Translation' },
    tierType: 'symbolic-association',
    contentType: 'translation',
    hosts: [{ hostLayerId: s.layerId, preferred: true }],
  }) as { id: string };
  const blank = call(s.sessionId, 'units.prepareTextEdit', {
    unitId: s.unitId,
    textLayerId: linked.id,
  }) as UnitTextBasis;
  expect(call(s.sessionId, 'layers.metadata.get', { id: linked.id })).toMatchObject({ used: 0 });
  const payload = {
    linkType: 'direct',
    layerId: linked.id,
    hostLayerIds: [other.id],
    preferredHostLayerId: other.id,
  };
  expect(call(s.sessionId, 'layers.previewHosts', payload)).toMatchObject({
    blocked: false,
    removed: [{ texts: 0, drafts: 0 }],
  });
  call(s.sessionId, 'layers.setHosts', payload);
  expect(
    s.db.prepare('SELECT id FROM unit_texts WHERE id=?').get(blank.baseTextId),
  ).toBeUndefined();
  call(s.sessionId, 'units.undo', {});
  const restored = call(s.sessionId, 'units.prepareTextEdit', {
    unitId: s.unitId,
    textLayerId: linked.id,
  }) as UnitTextBasis;
  expect(restored.baseTextId).toBe(blank.baseTextId);
  expect(restored.baseFormRevision).toBeGreaterThan(blank.baseFormRevision);
  call(s.sessionId, 'units.setCertainty', {
    unitIds: [s.unitId],
    textLayerId: linked.id,
    value: 'certain',
    operationId: 'certainty-host',
  });
  expect(call(s.sessionId, 'layers.previewHosts', payload)).toMatchObject({
    blocked: true,
    removed: [{ texts: 1, drafts: 0 }],
  });
});

it('rejects removal of languages used by explicit ranges or pending evidence, while default changes leave explicit facts intact', () => {
  const s = setup();
  s.mark(0, 2);
  const view = () =>
    call(s.sessionId, 'layers.metadata.get', {
      id: s.layerId,
    }) as import('./layerMetadata').LayerMetadataView;
  const before = view();
  call(s.sessionId, 'layers.metadata.update', {
    id: s.layerId,
    baseline: before.baseline,
    operationId: 'change-default-language',
    patch: { languageId: 'second-language' },
  });
  expect(s.state().ranges).toMatchObject([{ languageId: 'second-language' }]);
  call(s.sessionId, 'units.updateText', { unitId: s.unitId, textLayerId: s.layerId, text: 'aXcd' });
  const current = view();
  expect(() =>
    call(s.sessionId, 'layers.metadata.update', {
      id: s.layerId,
      baseline: current.baseline,
      operationId: 'remove-used-language',
      patch: {
        languageId: before.metadata.languageId,
        languages: before.members.filter((m) => m.languageId !== 'second-language'),
      },
    }),
  ).toThrow('layer language is in use');
  expect(
    s.state().ranges.some((r) => r.evidence.some((e) => e.languageId === 'second-language')),
  ).toBe(true);
});

it('replays structural identities before replaying later language edits', () => {
  const s = setup();
  s.mark(1, 4);
  const split = call(s.sessionId, 'units.split', {
    unitId: s.unitId,
    textLayerId: s.layerId,
    time: 500,
    cutIndex: 2,
    rawInput: 'ab cd',
    operationId: 'split-history',
  }) as { left: { id: string }; right: { id: string } };
  const read = (unitId: string) =>
    call(s.sessionId, 'units.language.get', {
      unitId,
      textLayerId: s.layerId,
    }) as TextLanguageState;
  const mark = (unitId: string, end: number, operationId: string) =>
    call(s.sessionId, 'units.language.mark', {
      unitId,
      textLayerId: s.layerId,
      basis: read(unitId).basis,
      start: 0,
      end,
      languageId: null,
      operationId,
    });
  mark(split.right.id, 1, 'after-split');
  const right = read(split.right.id).ranges;
  call(s.sessionId, 'units.undo', {});
  call(s.sessionId, 'units.undo', {});
  call(s.sessionId, 'units.redo', {});
  call(s.sessionId, 'units.redo', {});
  expect(read(split.right.id).ranges).toEqual(right);
  const preview = call(s.sessionId, 'units.mergePreview', {
    keepId: split.left.id,
    removeId: split.right.id,
  }) as { baseline: string };
  const merged = call(s.sessionId, 'units.merge', {
    keepId: split.left.id,
    removeId: split.right.id,
    baseline: preview.baseline,
    operationId: 'merge-history',
  }) as { id: string };
  mark(merged.id, 1, 'after-merge');
  const ranges = read(merged.id).ranges;
  call(s.sessionId, 'units.undo', {});
  call(s.sessionId, 'units.undo', {});
  call(s.sessionId, 'units.redo', {});
  call(s.sessionId, 'units.redo', {});
  expect(read(merged.id).ranges).toEqual(ranges);
});

it('keeps the original atomic save basis in its receipt after subsequent writes', () => {
  const s = setup();
  const payload = {
    unitId: s.unitId,
    textLayerId: s.layerId,
    text: 'changed',
    draftBasis: s.basis(),
    replacement: { start: 0, end: 5, text: 'changed' },
  };
  const saved = call(s.sessionId, 'units.updateText', {
    ...payload,
    operationId: 'atomic-save',
  }) as { textBasis: UnitTextBasis };
  s.mark(0, 2);
  const result = call(s.sessionId, 'units.inspectEdit', {
    kind: 'viewText',
    operationId: 'atomic-save',
    payload,
  }) as { status: string; result: { textBasis: UnitTextBasis } };
  expect(result.status).toBe('committed');
  expect(result.result.textBasis).toEqual(saved.textBasis);
  expect(result.result.textBasis.baseFormRevision).toBeLessThan(s.basis().baseFormRevision);
  expect(
    call(s.sessionId, 'units.inspectEdit', {
      kind: 'viewText',
      operationId: 'atomic-save',
      payload: { ...payload, replacement: undefined },
    }),
  ).toMatchObject({ status: 'conflict' });
});

it('purges confirmed and pending language ownership atomically, preserving another manuscript after reopen', () => {
  const s = setup();
  s.mark(0, 2);
  call(s.sessionId, 'units.updateText', { unitId: s.unitId, textLayerId: s.layerId, text: 'aXcd' });
  s.mark(3, 4);
  expect(s.state().ranges.map((r) => r.state)).toContain('confirmed');
  expect(s.state().ranges.map((r) => r.state)).toContain('pending');
  const other = call(s.sessionId, 'manuscripts.create', { title: { und: 'Keep' } }) as {
    id: string;
  };
  call(s.sessionId, 'manuscripts.delete', { id: s.manuscriptId });
  const generation = (
    s.db.prepare('SELECT generation FROM manuscripts WHERE id=?').get(s.manuscriptId) as {
      generation: number;
    }
  ).generation;
  const ranges = s.db.prepare('SELECT * FROM unit_text_language_ranges').all();
  const evidence = s.db.prepare('SELECT * FROM unit_text_language_evidence').all();
  expect(evidence.length).toBeGreaterThan(0);
  s.db.exec(
    "CREATE TEMP TRIGGER fail_purge BEFORE DELETE ON layers BEGIN SELECT RAISE(ABORT, 'test purge failure'); END",
  );
  expect(() =>
    purgeManuscript(s.db, s.manuscriptId, { allowEarly: true, expectedGeneration: generation }),
  ).toThrow('test purge failure');
  expect(s.db.prepare('SELECT * FROM unit_text_language_ranges').all()).toEqual(ranges);
  expect(s.db.prepare('SELECT * FROM unit_text_language_evidence').all()).toEqual(evidence);
  s.db.exec('DROP TRIGGER fail_purge');
  purgeManuscript(s.db, s.manuscriptId, { allowEarly: true, expectedGeneration: generation });
  expect(s.db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  closeDesktopSession(s.sessionId);
  const reopened = openDesktopSession(s.dir, [s.dir]);
  const db = requireDesktopSession(reopened.sessionId).db;
  expect(db.prepare('SELECT id FROM manuscripts').all()).toEqual([{ id: other.id }]);
  expect(db.prepare('SELECT * FROM unit_text_language_ranges').all()).toEqual([]);
  expect(db.prepare('SELECT * FROM unit_text_language_evidence').all()).toEqual([]);
});

function bindOrthography(
  s: ReturnType<typeof setup>,
  original: import('./layerMetadata').LayerMetadataView,
) {
  const ortho = call(s.sessionId, 'orthographies.create', {
    languageId: 'second-language',
    name: { und: 'Field notation' },
    scriptTag: 'Latn',
    sourceType: 'user-custom',
  }) as { id: string };
  const members = original.members.map((m) =>
    m.languageId === 'second-language' ? { ...m, orthographyId: ortho.id } : m,
  );
  call(s.sessionId, 'layers.metadata.update', {
    id: s.layerId,
    baseline: original.baseline,
    operationId: 'member-orthography',
    patch: { languages: members },
  });
  return { members, ortho };
}

function pendingLanguageEvidence() {
  const s = setup();
  s.mark(0, 2);
  call(s.sessionId, 'units.updateText', { unitId: s.unitId, textLayerId: s.layerId, text: 'aXcd' });
  const layer = call(s.sessionId, 'layers.metadata.get', {
    id: s.layerId,
  }) as import('./layerMetadata').LayerMetadataView;
  const { members } = bindOrthography(s, layer);
  const expected = s.state();
  expect(expected.ranges.map((r) => r.state)).toEqual(['confirmed', 'pending']);
  const checkRestored = (sessionId: string) => {
    expect(call(sessionId, 'layers.metadata.get', { id: s.layerId })).toMatchObject({
      metadata: { languageId: layer.metadata.languageId },
      members,
    });
    expect(
      call(sessionId, 'units.language.get', { unitId: s.unitId, textLayerId: s.layerId }),
    ).toEqual(expected);
  };
  return { s, checkRestored };
}

it('rejects corrupted language payloads and accepts the maximum revision', () => {
  const { s } = pendingLanguageEvidence();
  const original = Object.fromEntries(
    projectTableNames(s.db).map((name) => [
      name,
      s.db
        .prepare(`SELECT ${projectColumnNames(s.db, name).join(',')} FROM ${name}`)
        .all() as Record<string, unknown>[],
    ]),
  );
  for (const corrupt of [
    (p: typeof original) => {
      p.project![0]!.form_revision = 0;
    },
    (p: typeof original) => {
      p.unit_text_language_ranges![0]!.end_utf16 = 10000;
    },
    (p: typeof original) => {
      p.unit_text_language_evidence![0]!.language_id = 'missing';
    },
    (p: typeof original) => {
      p.unit_text_language_ranges!.push({ ...p.unit_text_language_ranges![0], id: 'overlap' });
    },
  ]) {
    const payload = structuredClone(original);
    corrupt(payload);
    expect(() => assertCurrentProjectPayload(payload)).toThrow();
  }
  const maximum = structuredClone(original);
  maximum.project![0]!.form_revision = Number.MAX_SAFE_INTEGER;
  expect(() => assertCurrentProjectPayload(maximum)).not.toThrow();
});

for (const [label, kind, pack] of [
  ['full JYT', 'jyt', (s: ReturnType<typeof setup>) => exportDesktopJyt(s.db)],
  [
    'selected JYT',
    'jyt',
    (s: ReturnType<typeof setup>) => exportDesktopManuscriptJyt(s.db, [s.manuscriptId]),
  ],
  ['full JYM', 'jym', (s: ReturnType<typeof setup>) => exportDesktopJym(s.db, s.dir)],
  ['backup JYM', 'jym', (s: ReturnType<typeof setup>) => exportDesktopJym(s.db, s.dir, 'backup')],
] as const) {
  it(`round trips pending language evidence through ${label} and reopens the source`, () => {
    const { s, checkRestored } = pendingLanguageEvidence();
    const bytes = pack(s);
    const dir = mkdtempSync(join(tmpdir(), 'jieyu-language-package-'));
    roots.push(dir);
    (kind === 'jyt' ? importDesktopJyt : importDesktopJym)(dir, bytes);
    const opened = openDesktopSession(dir, [dir]);
    checkRestored(opened.sessionId);
    closeDesktopSession(opened.sessionId);
    checkRestored(openDesktopSession(s.dir, [s.dir]).sessionId);
  });
}

it('keeps pending language evidence after manuscript deletion, restore and reopen', () => {
  const { s, checkRestored } = pendingLanguageEvidence();
  closeDesktopSession(s.sessionId);
  const source = openDesktopSession(s.dir, [s.dir]);
  checkRestored(source.sessionId);
  call(source.sessionId, 'manuscripts.delete', { id: s.manuscriptId });
  closeDesktopSession(source.sessionId);
  const trash = openDesktopSession(s.dir, [s.dir]);
  call(trash.sessionId, 'manuscripts.restore', { id: s.manuscriptId });
  closeDesktopSession(trash.sessionId);
  checkRestored(openDesktopSession(s.dir, [s.dir]).sessionId);
});

it('persists per-member orthographies independently and rejects a binding from the wrong language', () => {
  const s = setup();
  const read = () =>
    call(s.sessionId, 'layers.metadata.get', {
      id: s.layerId,
    }) as import('./layerMetadata').LayerMetadataView;
  const { members, ortho } = bindOrthography(s, read());
  expect(read().members).toEqual(members);
  expect(() =>
    call(s.sessionId, 'layers.metadata.update', {
      id: s.layerId,
      baseline: read().baseline,
      operationId: 'wrong-member-orthography',
      patch: { languages: members.map((m) => ({ ...m, orthographyId: ortho.id })) },
    }),
  ).toThrow();
  closeDesktopSession(s.sessionId);
  const reopened = openDesktopSession(s.dir, [s.dir]);
  expect(call(reopened.sessionId, 'layers.metadata.get', { id: s.layerId })).toMatchObject({
    members,
  });
});

it('rolls back cross-layer migration when language members are missing, then replays both ownership tables', () => {
  const s = setup();
  s.mark(0, 2);
  call(s.sessionId, 'units.updateText', { unitId: s.unitId, textLayerId: s.layerId, text: 'aXcd' });
  const before = s.state();
  const target = call(s.sessionId, 'layers.create', {
    manuscriptId: s.manuscriptId,
    key: 'target',
    name: { und: 'Target' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  const move = { id: s.layerId, mode: 'migrate', targetLayerId: target.id };
  expect(() => call(s.sessionId, 'layers.delete', move)).toThrow();
  expect(s.state()).toEqual(before);
  const metadata = call(s.sessionId, 'layers.metadata.get', {
    id: target.id,
  }) as import('./layerMetadata').LayerMetadataView;
  call(s.sessionId, 'layers.metadata.update', {
    id: target.id,
    baseline: metadata.baseline,
    operationId: 'migration-members',
    patch: {
      languages: [...metadata.members, { languageId: 'second-language', orthographyId: null }],
    },
  });
  call(s.sessionId, 'layers.delete', move);
  const read = () =>
    call(s.sessionId, 'units.language.get', {
      unitId: s.unitId,
      textLayerId: target.id,
    }) as TextLanguageState;
  expect(read().ranges).toEqual(before.ranges);
  expect(s.db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  call(s.sessionId, 'units.undo', {});
  expect(s.state().ranges).toEqual(before.ranges);
  call(s.sessionId, 'units.redo', {});
  expect(read().ranges).toEqual(before.ranges);
});

it('advances only a declared queued successor and keeps unrelated prepared slots writable', () => {
  const s = setup();
  const original = s.basis();
  call(s.sessionId, 'units.putTextDraft', {
    unitId: s.unitId,
    textLayerId: s.layerId,
    ...original,
    rawInput: 'later',
  });
  call(s.sessionId, 'units.updateText', {
    unitId: s.unitId,
    textLayerId: s.layerId,
    text: 'first',
    draftBasis: { ...original, rawInput: 'later' },
    operationId: 'predecessor',
  });
  const successor = call(s.sessionId, 'units.readTextDraft', {
    unitId: s.unitId,
    textLayerId: s.layerId,
  }) as UnitTextDraft;
  expect(successor).toMatchObject({ ...s.basis(), rawInput: 'later', matchesCurrent: true });
  const blank = call(s.sessionId, 'units.create', {
    layerId: s.layerId,
    startMs: 1200,
    endMs: 1800,
    text: '',
  }) as { id: string };
  const empty = call(s.sessionId, 'units.prepareTextEdit', {
    unitId: blank.id,
    textLayerId: s.layerId,
  }) as UnitTextBasis;
  call(s.sessionId, 'units.updateText', {
    unitId: s.unitId,
    textLayerId: s.layerId,
    text: 'later',
    draftBasis: {
      baseBody: successor.baseBody,
      baseTextId: successor.baseTextId,
      baseFormRevision: successor.baseFormRevision,
      baseLayerLanguageBasis: successor.baseLayerLanguageBasis,
      baseRole: successor.baseRole,
      basisNeedsReview: successor.basisNeedsReview,
    },
    operationId: 'successor',
  });
  expect(
    call(s.sessionId, 'units.readTextDraft', { unitId: s.unitId, textLayerId: s.layerId }),
  ).toBeNull();
  call(s.sessionId, 'units.updateText', {
    unitId: blank.id,
    textLayerId: s.layerId,
    text: 'next',
    draftBasis: empty,
    operationId: 'other-slot',
  });
  expect(call(s.sessionId, 'units.get', { id: blank.id })).toMatchObject({
    text: 'next',
    textId: empty.baseTextId,
  });
});

it('batch reads a 512-segment language manuscript and replays its last 25 steps', () => {
  const s = setup();
  for (let index = 0; index < 512; index++) {
    const u = call(s.sessionId, 'units.create', {
      layerId: s.layerId,
      startMs: 1000 + index * 2,
      endMs: 1001 + index * 2,
      text: 'ab cd',
    }) as { id: string };
    const basis = call(s.sessionId, 'units.prepareTextEdit', {
      unitId: u.id,
      textLayerId: s.layerId,
    });
    call(s.sessionId, 'units.language.mark', {
      unitId: u.id,
      textLayerId: s.layerId,
      basis,
      start: 0,
      end: 2,
      languageId: 'second-language',
      operationId: `bulk-language-${index}`,
    });
  }
  const read = () =>
    call(s.sessionId, 'units.list', { layerId: s.layerId }) as {
      id: string;
      languageRanges: TextLanguageState['ranges'];
    }[];
  const loaded = read();
  expect(loaded).toHaveLength(513);
  expect(loaded.filter((u) => u.languageRanges.length === 1)).toHaveLength(512);
  for (let step = 0; step < 25; step++) call(s.sessionId, 'units.undo', {});
  for (let step = 0; step < 25; step++) call(s.sessionId, 'units.redo', {});
  expect(read().map((u) => [u.id, u.languageRanges])).toEqual(
    loaded.map((u) => [u.id, u.languageRanges]),
  );
}, 40_000);

it('reopens intact evidence on both sides of an emoji language boundary', () => {
  const s = setup('😀🐈');
  s.mark(0, 2);
  call(s.sessionId, 'units.updateText', {
    unitId: s.unitId,
    textLayerId: s.layerId,
    text: '😀X🐈',
    replacement: { start: 2, end: 2, text: 'X' },
  });
  closeDesktopSession(s.sessionId);
  const { sessionId } = openDesktopSession(s.dir, [s.dir]);
  const { ranges } = call(sessionId, 'units.language.get', {
    unitId: s.unitId,
    textLayerId: s.layerId,
  }) as TextLanguageState;
  const evidence = ranges.find((r) => r.state === 'pending')!.evidence;
  expect(
    evidence.map((e) => e.sourceBody.slice(e.sourceStartUtf16, e.sourceEndUtf16)).sort(),
  ).toEqual(['😀', '🐈'].sort());
});

it('refuses a stale displayed body before preparing an editor and preserves committed text on reopen', async () => {
  const s = setup('A');
  call(s.sessionId, 'units.updateText', { unitId: s.unitId, textLayerId: s.layerId, text: 'B' });
  const { layerTextStore, textKey } = await import('../../pages/desktopTranscriptionTextKey');
  const { store } = layerTextStore({
    prepareTextEdit: async () => s.basis(),
    saveText: async () => {
      throw new Error('unexpected save');
    },
    inspectTextSave: async () => 'not-submitted',
    discardTextDraft: async () => {},
    persistTextDraft: async () => {},
  });
  const key = textKey(s.layerId, s.unitId);
  await expect(store.prepare!(key, 'A')).rejects.toThrow();
  expect(store.committedBasis(key)).toBeUndefined();
  closeDesktopSession(s.sessionId);
  const { sessionId } = openDesktopSession(s.dir, [s.dir]);
  const state = call(sessionId, 'units.language.get', {
    unitId: s.unitId,
    textLayerId: s.layerId,
  }) as TextLanguageState;
  expect(state.basis.baseBody).toBe('B');
});

it.each([false, true])('reopens a merged grapheme (marked=%s)', (marked) => {
  const s = setup('a');
  if (marked) s.mark(0, 1);
  const right = call(s.sessionId, 'units.create', {
    layerId: s.layerId,
    startMs: 1000,
    endMs: 2000,
    text: '\u0301',
  }) as { id: string };
  const ids = { keepId: s.unitId, removeId: right.id };
  const { baseline } = call(s.sessionId, 'units.mergePreview', ids) as { baseline: string };
  const merged = call(s.sessionId, 'units.merge', {
    ...ids,
    baseline,
    separator: '',
    operationId: 'merge-grapheme',
  }) as { id: string };
  closeDesktopSession(s.sessionId);
  const { sessionId } = openDesktopSession(s.dir, [s.dir]);
  const state = call(sessionId, 'units.language.get', {
    unitId: merged.id,
    textLayerId: s.layerId,
  }) as TextLanguageState;
  expect(state.basis.baseBody).toBe('a\u0301');
  if (!marked) {
    expect(state.ranges).toEqual([]);
    return;
  }
  expect(state.ranges).toMatchObject([{ start: 0, end: 2, state: 'pending', reason: 'grapheme' }]);
  expect(state.ranges[0]!.evidence.map((e) => e.sourceBody).sort()).toEqual(['a', '\u0301']);
});

it('restricts pending repairs to unresolved text and reopens the partial repair', () => {
  const s = setup('abc');
  s.mark(0, 1);
  call(s.sessionId, 'units.updateText', {
    unitId: s.unitId,
    textLayerId: s.layerId,
    text: 'aXYbc',
    replacement: { start: 1, end: 1, text: 'XY' },
  });
  const prior = s.state();
  const repair = (start: number, end: number) =>
    call(s.sessionId, 'units.language.mark', {
      unitId: s.unitId,
      textLayerId: s.layerId,
      basis: prior.basis,
      start,
      end,
      languageId: null,
      pendingOnly: true,
      operationId: crypto.randomUUID(),
    });
  for (const [start, end] of [
    [0, 1],
    [0, 2],
    [3, 5],
  ] as const)
    expect(() => repair(start, end)).toThrow('selection is outside pending language');
  repair(1, 2);
  closeDesktopSession(s.sessionId);
  const { sessionId } = openDesktopSession(s.dir, [s.dir]);
  const state = call(sessionId, 'units.language.get', {
    unitId: s.unitId,
    textLayerId: s.layerId,
  }) as TextLanguageState;
  expect(state.ranges).toMatchObject([prior.ranges[0]!, { start: 2, end: 3, state: 'pending' }]);
  const oldEvidence = prior.ranges.find((r) => r.state === 'pending')!.evidence;
  const remaining = state.ranges.find((r) => r.state === 'pending')!.evidence;
  expect(remaining).toHaveLength(oldEvidence.length);
  expect(remaining).toEqual(
    expect.arrayContaining(
      oldEvidence.map(({ id: _id, ...facts }) => expect.objectContaining(facts)),
    ),
  );
});

it('returns one usage location per language at 20,000 characters and 4,000 ranges', () => {
  const s = setup('abcd '.repeat(4000));
  const textId = s.basis().baseTextId;
  const insert = s.db.prepare(
    "INSERT INTO unit_text_language_ranges(id,text_id,layer_id,start_utf16,end_utf16,state,language_id) VALUES(?,?,?,?,?,'confirmed','second-language')",
  );
  s.db.transaction(() => {
    for (let i = 0; i < 4000; i++) insert.run(String(i), textId, s.layerId, i * 5, i * 5 + 4);
  })();
  const view = call(s.sessionId, 'layers.metadata.get', {
    id: s.layerId,
  }) as import('./layerMetadata').LayerMetadataView;
  expect(view.languageUseLocations).toHaveLength(1);
  expect(view.languageUseLocations[0]).toEqual({
    languageId: 'second-language',
    unitId: s.unitId,
    start: 0,
    end: 4,
    excerpt: 'abcd',
  });
  expect(Buffer.byteLength(JSON.stringify(view))).toBeLessThan(20000);
  const members = call(s.sessionId, 'layers.listLanguageMembers', { id: s.layerId });
  expect(members).toEqual(view.members);
});

it('jumps across text, language and record changes together and reopens the restored values', () => {
  const s = setup();
  const target = { unitId: s.unitId, textLayerId: s.layerId };
  const scopeId = 'manuscript/' + s.manuscriptId;
  const summary = () =>
    call(s.sessionId, 'history.readSummary', { scopeId }) as ReturnType<
      typeof import('./historyJump').readHistorySummary
    >;
  const jump = (frameId: string, operationId: string) => {
    const { epoch, revisions } = summary();
    expect(
      call(s.sessionId, 'history.jump', {
        scopeId,
        epoch,
        revisions,
        target: { kind: 'after', frameId },
        operationId,
      }),
    ).toMatchObject({ status: 'committed', moved: 3 });
  };
  const read = (sessionId: string) => ({
    record: call(sessionId, 'units.record.get', target),
    ranges: (call(sessionId, 'units.language.get', target) as TextLanguageState).ranges,
    text: (call(sessionId, 'units.get', { id: s.unitId }) as { text: string }).text,
  });
  const before = read(s.sessionId);
  const first = summary().current!;
  call(s.sessionId, 'units.updateText', {
    ...target,
    text: 'ab cd!',
    replacement: { start: 5, end: 5, text: '!' },
  });
  s.mark(0, 2);
  call(s.sessionId, 'units.record.update', {
    ...target,
    operationId: 'record',
    baseline: read(s.sessionId).record,
    patch: { actualForm: 'A' },
  });
  const last = summary().current!;
  const after = read(s.sessionId);
  expect(after).toMatchObject({
    text: 'ab cd!',
    record: { actualForm: 'A' },
    ranges: [{ languageId: 'second-language' }],
  });
  jump(first, 'go-back');
  expect(read(s.sessionId)).toEqual(before);
  jump(last, 'go-forward');
  expect(read(s.sessionId)).toEqual(after);
  closeDesktopSession(s.sessionId);
  expect(read(openDesktopSession(s.dir, [s.dir]).sessionId)).toEqual(after);
});

it.each(['mark', 'default'] as const)(
  'rejects stale batch merge after a language %s change and preserves it through replay and reopen',
  (change) => {
    const s = setup();
    const ids = [
      s.unitId,
      ...[1, 2].map(
        (i) =>
          (
            call(s.sessionId, 'units.create', {
              layerId: s.layerId,
              startMs: i * 1000,
              endMs: (i + 1) * 1000,
              text: 'more',
            }) as { id: string }
          ).id,
      ),
    ];
    const selection = { keepId: s.unitId, removeId: ids[1]!, unitIds: ids };
    const preview = () =>
      (call(s.sessionId, 'units.mergePreview', selection) as { baseline: string }).baseline;
    const stale = preview();
    if (change === 'mark') s.mark(0, 2);
    else {
      const layer = call(s.sessionId, 'layers.metadata.get', {
        id: s.layerId,
      }) as import('./layerMetadata').LayerMetadataView;
      call(s.sessionId, 'layers.metadata.update', {
        id: s.layerId,
        baseline: layer.baseline,
        operationId: 'change-default',
        patch: { languageId: 'second-language' },
      });
    }
    const before = s.state();
    const merge = (baseline: string) =>
      call(s.sessionId, 'units.merge', { ...selection, baseline, operationId: 'merge-' + change });
    expect(() => merge(stale)).toThrow('merge baseline changed');
    const rows = () => call(s.sessionId, 'units.list', { layerId: s.layerId });
    expect(rows()).toHaveLength(3);
    expect(s.state()).toEqual(before);
    const { id } = merge(preview()) as { id: string };
    const readMerged = (sessionId = s.sessionId) =>
      call(sessionId, 'units.language.get', {
        unitId: id,
        textLayerId: s.layerId,
      }) as TextLanguageState;
    const merged = readMerged();
    expect(merged.basis.baseBody).toBe('ab cd more more');
    if (change === 'default') expect(merged.defaultId).toBe('second-language');
    if (change === 'mark')
      expect(merged.ranges).toMatchObject([{ start: 0, end: 2, languageId: 'second-language' }]);
    expect(merged.basis.baseLayerLanguageBasis).toBe(before.basis.baseLayerLanguageBasis);
    call(s.sessionId, 'units.undo', {});
    expect(rows()).toHaveLength(3);
    expect(s.state().ranges).toEqual(before.ranges);
    call(s.sessionId, 'units.redo', {});
    expect(rows()).toHaveLength(1);
    const after = readMerged();
    expect(after.ranges).toEqual(merged.ranges);
    closeDesktopSession(s.sessionId);
    const reopened = openDesktopSession(s.dir, [s.dir]);
    expect(readMerged(reopened.sessionId)).toEqual(after);
  },
);
