import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import {
  grantExchangePath,
  previewExchangePath,
  resetExchangePathGrants,
} from '../../desktop/exchangePathGrant';
import { callDesktopSession } from './desktopCall';
import { openProject } from './openProject';
import { createConfiguredProject } from './projectCreation';
import {
  closeDesktopSession,
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from './projectSession';
import { historyState } from './sessionHistory';

const roots: string[] = [];
afterEach(() => {
  resetExchangePathGrants();
  resetDesktopSessions();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function createArchive(folder: string) {
  const project = openProject(folder);
  try {
    return createConfiguredProject(project.db, {
      operationId: 'create',
      projectId: 'p',
      authorizedTarget: folder,
      title: { und: 'Archive' },
      objectLanguages: [{ languageId: 'a' }],
      workingLanguages: [{ languageId: 'b' }],
      newLanguages: ['a', 'b'].map((draftId) => ({
        draftId,
        definition: { name: { und: draftId }, sourceType: 'user-custom' },
      })),
    });
  } finally {
    project.close();
  }
}

function setup() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'jieyu-foreign-outcome-')));
  roots.push(root);
  const folder = join(root, 'project');
  const created = createArchive(folder);
  const { sessionId } = openDesktopSession(folder, [folder]);
  const file = join(root, 'private.eaf');
  writeFileSync(
    file,
    `<?xml version="1.0" encoding="UTF-8"?>
<ANNOTATION_DOCUMENT>
  <HEADER MEDIA_FILE="" TIME_UNITS="milliseconds">
    <MEDIA_DESCRIPTOR MEDIA_URL="test.wav" MIME_TYPE="audio/x-wav" />
    <PROPERTY NAME="jieyu:layer-meta:transcription">{"role":"transcription"}</PROPERTY>
  </HEADER>
  <TIME_ORDER>
    <TIME_SLOT TIME_SLOT_ID="ts1" TIME_VALUE="0" />
    <TIME_SLOT TIME_SLOT_ID="ts2" TIME_VALUE="1000" />
  </TIME_ORDER>
  <TIER TIER_ID="transcription" LINGUISTIC_TYPE_REF="default-lt">
    <ANNOTATION>
      <ALIGNABLE_ANNOTATION ANNOTATION_ID="a1" TIME_SLOT_REF1="ts1" TIME_SLOT_REF2="ts2">
        <ANNOTATION_VALUE>private sentence</ANNOTATION_VALUE>
      </ALIGNABLE_ANNOTATION>
    </ANNOTATION>
  </TIER>
  <LINGUISTIC_TYPE LINGUISTIC_TYPE_ID="default-lt" TIME_ALIGNABLE="true" />
</ANNOTATION_DOCUMENT>`,
  );
  writeFileSync(join(root, 'test.wav'), 'RIFF0000WAVEfmt synthetic-audio');
  const args = {
    operationId: 'annotation-import',
    grantId: grantExchangePath(sessionId, file, 'import'),
    configuration: {
      title: { und: 'Private title' },
      objectLanguageId: created.objectLanguages[0]!.languageId,
      workingLanguageId: created.workingLanguages[0]!.languageId,
      fieldValues: {},
      layerFieldValues: {},
    },
  };
  const method = 'exchange.importFile';
  const prepare = (grantId: string) =>
    callDesktopSession(
      sessionId,
      'imports.reconcile',
      { action: 'prepare', method, args: { ...args, grantId } },
      undefined,
      11,
    );
  const serialized = JSON.stringify(prepare(args.grantId));
  const otherGrant = grantExchangePath(sessionId, file, 'import');
  const otherTicket = prepare(otherGrant);
  for (const secret of [root, args.grantId, args.configuration.title.und])
    expect(serialized).not.toContain(secret);
  expect(previewExchangePath(sessionId, args.grantId, 'import')).toBe(file);
  // Only the preflight ticket survives the lost reply.
  expect(() => {
    callDesktopSession(sessionId, method, args, undefined, 11);
    throw Error('lost import reply');
  }).toThrow('lost import reply');
  expect(() => previewExchangePath(sessionId, args.grantId, 'import')).toThrow('not granted');
  // Grant identity does not participate in the ticket. A changed companion does.
  expect(JSON.stringify(otherTicket)).toBe(serialized);
  writeFileSync(join(root, 'test.wav'), 'RIFF0000WAVEfmt other-audio');
  expect(() => prepare(otherGrant)).toThrow('import source changed');
  const changed = prepare(grantExchangePath(sessionId, file, 'import'));
  expect(
    callDesktopSession(
      sessionId,
      'imports.reconcile',
      { action: 'inspect', ticket: changed },
      undefined,
      11,
    ),
  ).toEqual({ status: 'conflict' });
  expect(previewExchangePath(sessionId, otherGrant, 'import')).toBe(file);
  const { db } = requireDesktopSession(sessionId);
  expect(db.prepare('SELECT id FROM manuscripts WHERE deleted_at IS NULL').all()).toHaveLength(1);
  return { sessionId, folder, grantId: args.grantId, serialized };
}

it.each([false, true])(
  'checks the original annotation import after closing the owner session (undone=%s)',
  (undone) => {
    const { sessionId, folder, grantId, serialized } = setup();
    if (undone) {
      const scopeId = 'project/p';
      const frame = historyState(sessionId, scopeId).undo.at(-1)!;
      callDesktopSession(
        sessionId,
        'history.undo',
        {
          scopeId,
          frameId: frame.frameId,
          operationId: 'undo-import',
          revisions: Object.fromEntries(
            frame.scopeIds.map((scope) => [scope, historyState(sessionId, scope).revision]),
          ),
        },
        undefined,
        11,
      );
    }
    closeDesktopSession(sessionId);
    const { sessionId: next } = openDesktopSession(folder, [folder]);
    expect(next).not.toBe(sessionId);
    expect(() => previewExchangePath(next, grantId, 'import')).toThrow('not granted');
    const { db } = requireDesktopSession(next);
    const inspect = () =>
      callDesktopSession(
        next,
        'imports.reconcile',
        { action: 'inspect', ticket: JSON.parse(serialized) as unknown },
        undefined,
        22,
      );
    const before = db.prepare('SELECT total_changes()').get();
    const outcome = inspect();
    if (undone) expect(outcome).toEqual({ status: 'unavailable' });
    else {
      const items = db
        .prepare(
          `SELECT 'manuscript' AS kind,id,json_extract(title_json,'$.und') AS name FROM manuscripts UNION ALL SELECT 'asset',id,display_name FROM project_assets`,
        )
        .all();
      expect(items).toHaveLength(3);
      expect(outcome).toEqual({ status: 'committed', items: expect.arrayContaining(items) });
      expect((outcome as { items: unknown[] }).items).toHaveLength(3);
    }
    expect(inspect()).toEqual(outcome);
    expect(db.prepare('SELECT total_changes()').get()).toEqual(before);
    expect(db.prepare('SELECT id FROM manuscripts WHERE deleted_at IS NULL').all()).toHaveLength(
      undone ? 0 : 1,
    );
  },
);

function liftSetup() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'jieyu-lift-outcome-')));
  roots.push(root);
  const folder = join(root, 'project');
  createArchive(folder);
  const { sessionId } = openDesktopSession(folder, [folder]);
  const file = join(root, 'words.lift');
  const xml =
    '<lift version="0.13"><entry id="e1"><lexical-unit><form lang="und"><text>word</text></form></lexical-unit><sense id="s1"><definition><form lang="und"><text>meaning</text></form></definition></sense></entry></lift>';
  writeFileSync(file, xml);
  const args = (operationId: string) => ({
    grantId: grantExchangePath(sessionId, file, 'import'),
    operationId,
  });
  const method = 'exchange.importFile';
  const prepare = (a: ReturnType<typeof args>) =>
    callDesktopSession(
      sessionId,
      'imports.reconcile',
      { action: 'prepare', method, args: a },
      undefined,
      11,
    ) as import('./importOutcome').ImportTicket;
  const inspect = (ticket: ReturnType<typeof prepare>) =>
    callDesktopSession(
      sessionId,
      'imports.reconcile',
      { action: 'inspect', ticket },
      undefined,
      11,
    );
  const save = (a: ReturnType<typeof args>, importFingerprint?: string) =>
    callDesktopSession(
      sessionId,
      method,
      { ...a, ...(importFingerprint !== undefined ? { importFingerprint } : {}) },
      undefined,
      11,
    );
  const { db } = requireDesktopSession(sessionId);
  return { root, file, xml, sessionId, args, prepare, inspect, save, db };
}
it('tracks the actual LIFT entry when its source is reused, including undo and redo', () => {
  const { sessionId, args, prepare, inspect, save } = liftSetup();
  save(args('first'));
  const a = args('next'),
    ticket = prepare(a);
  expect(inspect(ticket)).toEqual({ status: 'pending' });
  const result = save(a, ticket.fingerprint);
  expect(result).toEqual({ written: 1, unprojected: [] });
  expect(save(a, ticket.fingerprint)).toEqual(result);
  expect(save(a)).toEqual(result);
  expect(
    callDesktopSession(
      sessionId,
      'units.inspectEdit',
      {
        operationId: a.operationId,
        kind: 'annotationImport',
        payload: { grantId: a.grantId, importFingerprint: ticket.fingerprint },
      },
      undefined,
      11,
    ),
  ).toEqual({ status: 'committed', result });
  const committed = {
    status: 'committed',
    items: [{ kind: 'lexeme', name: 'word', id: expect.any(String) }],
  };
  expect(inspect(ticket)).toEqual(committed);
  const scopeId = 'project/p';
  for (const direction of ['undo', 'redo'] as const) {
    const h = historyState(sessionId, scopeId);
    callDesktopSession(
      sessionId,
      'history.' + direction,
      {
        scopeId,
        frameId: h[direction].at(-1)!.frameId,
        revisions: { [scopeId]: h.revision },
        operationId: direction,
      },
      undefined,
      11,
    );
    expect(inspect(ticket)).toEqual(direction === 'undo' ? { status: 'unavailable' } : committed);
  }
});
it('does not authorize changed LIFT sidecars after pending observations expire', () => {
  const { root, file, xml, db, args, prepare, save, inspect } = liftSetup();
  writeFileSync(file, xml.replace('<definition>', '<illustration href="photo.png"/><definition>'));
  writeFileSync(join(root, 'photo.png'), 'initial');
  const a = args('first'),
    ticket = prepare(a);
  for (let i = 0; i < 513; i++) prepare({ ...a, operationId: String(i) });
  expect(inspect(ticket)).toEqual({ status: 'not-found' });
  writeFileSync(join(root, 'photo.png'), 'changed');
  expect(() => prepare(a)).toThrow('import source changed');
  expect(() => save(a)).toThrow('import source changed');
  expect(() => save(args('first'), ticket.fingerprint)).toThrow('import source changed');
  expect(db.prepare('SELECT id FROM lexemes').all()).toEqual([]);
  expect(
    db.prepare("SELECT operation_id FROM edit_receipts WHERE operation_id='first'").all(),
  ).toEqual([]);
});
