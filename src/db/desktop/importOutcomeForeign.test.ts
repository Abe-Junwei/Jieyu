import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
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

vi.mock('./schema', async (importOriginal) => {
  const base = await importOriginal<typeof import('./schema')>();
  const { identifierSchema } = await import('../../test/identifierSchema');
  return { ...base, DESKTOP_PROJECT_SCHEMA_SQL: identifierSchema(base.DESKTOP_PROJECT_SCHEMA_SQL) };
});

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
      shortCode: 'MiX4',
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
  // Picking the same file again does not reproduce the old request identity.
  expect(
    callDesktopSession(
      sessionId,
      'imports.reconcile',
      { action: 'inspect', ticket: otherTicket },
      undefined,
      11,
    ),
  ).toEqual({ status: 'conflict' });
  expect(previewExchangePath(sessionId, otherGrant, 'import')).toBe(file);
  const { db } = requireDesktopSession(sessionId);
  expect(db.prepare('SELECT serial FROM manuscripts WHERE deleted_at IS NULL').all()).toEqual([
    { serial: 1 },
  ]);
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
      const numbers = ['MiX4_doc_0001', 'MiX4_res_0001', 'MiX4_aud_0001'];
      expect(outcome).toEqual({ status: 'committed', numbers: expect.arrayContaining(numbers) });
      expect((outcome as { numbers: string[] }).numbers).toHaveLength(numbers.length);
    }
    expect(inspect()).toEqual(outcome);
    expect(db.prepare('SELECT total_changes()').get()).toEqual(before);
    expect(db.prepare('SELECT serial FROM manuscripts WHERE deleted_at IS NULL').all()).toEqual(
      undone ? [] : [{ serial: 1 }],
    );
    expect(db.prepare("SELECT high_water FROM identifier_counters WHERE kind='doc'").get()).toEqual(
      { high_water: 1 },
    );
  },
);
