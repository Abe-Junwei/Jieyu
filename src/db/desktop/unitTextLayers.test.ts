import { declareFixtureRoles } from '../../test/desktopConfiguredFixture';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { callDesktopFixture as callDesktopSession } from '../../test/desktopLayerFixture';
import { openDesktopFixture as openProject } from '../../test/desktopLayerFixture';
import {
  closeDesktopSession,
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from './projectSession';
import { deleteManuscript } from './manuscripts';
import { purgeManuscript } from './manuscriptPurge';
import { exportDesktopJyt, importDesktopJyt } from './projectExchange';
import { getUnit, listUnits } from './units';

const roots: string[] = [];

function folder(): string {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-text-layers-'));
  roots.push(root);
  writeFileSync(join(root, 'a.wav'), '');
  return root;
}

afterEach(() => {
  resetDesktopSessions();
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots.length = 0;
});

interface Seeded {
  manuscriptId: string;
  tx: string;
  tr: string;
  loose: string;
  unitId: string;
}

function seed(sessionId: string): Seeded {
  const call = (method: string, input: Record<string, unknown>) =>
    callDesktopSession(sessionId, method as never, input as never) as { id: string };
  const media = call('media.create', { relpath: 'a.wav', sha256: 'aa', duration: 3 });
  const manuscript = call('manuscripts.create', { title: { und: '文稿' }, mediaId: media.id });
  const layer = (key: string, contentType: string, extra: Record<string, unknown> = {}) =>
    call('layers.create', {
      manuscriptId: manuscript.id,
      key,
      name: { zh: key },
      tierType: 'time-aligned',
      contentType,
      ...extra,
    }).id;
  declareFixtureRoles(requireDesktopSession(sessionId).db);
  const tx = layer('tx', 'transcription');
  const tr = layer('tr', 'translation', {
    tierType: 'symbolic-association',
    hosts: [{ hostLayerId: tx }],
  });
  const loose = layer('loose', 'translation', { tierType: 'symbolic-association' });
  const unitId = call('units.create', { layerId: tx, startMs: 0, endMs: 1000, text: 'ka' }).id;
  return { manuscriptId: manuscript.id, tx, tr, loose, unitId };
}

function textRows(sessionId: string, unitId: string): Array<{ layer_id: string; body: string }> {
  return requireDesktopSession(sessionId)
    .db.prepare('SELECT layer_id, body FROM unit_texts WHERE unit_id = ? ORDER BY layer_id')
    .all(unitId) as Array<{ layer_id: string; body: string }>;
}

describe('layer-scoped unit text', () => {
  it('persists independent certainty on an empty translation and restores it through text undo and reopen', () => {
    const dir = folder();
    const { sessionId } = openDesktopSession(dir, [dir]);
    const s = seed(sessionId);
    const call = (method: string, args: Record<string, unknown>) =>
      callDesktopSession(sessionId, method as never, args as never);
    call('units.setCertainty', {
      unitIds: [s.unitId],
      textLayerId: s.tx,
      value: 'certain',
      operationId: 'certainty-tx',
    });
    call('units.setCertainty', {
      unitIds: [s.unitId],
      textLayerId: s.tr,
      value: 'not_understood',
      operationId: 'certainty-tr',
    });
    const db = requireDesktopSession(sessionId).db;
    const textId = getUnit(db, s.unitId, s.tr)!.textId;
    expect(textId).not.toBeNull();
    expect(getUnit(db, s.unitId, s.tx)!.selfCertainty).toBe('certain');
    expect(getUnit(db, s.unitId, s.tr)!.selfCertainty).toBe('not_understood');
    call('units.updateText', { unitId: s.unitId, textLayerId: s.tr, text: '' });
    expect(getUnit(db, s.unitId, s.tr)!.selfCertainty).toBe('not_understood');
    call('units.updateText', { unitId: s.unitId, textLayerId: s.tr, text: 'translation' });
    expect(getUnit(db, s.unitId, s.tr)!.selfCertainty).toBe('not_understood');
    call('units.undo', { manuscriptId: s.manuscriptId });
    expect(getUnit(db, s.unitId, s.tr)).toMatchObject({
      textId,
      text: '',
      selfCertainty: 'not_understood',
    });
    call('units.undo', { manuscriptId: s.manuscriptId });
    expect(getUnit(db, s.unitId, s.tr)!.textId).not.toBeNull();
    call('units.redo', { manuscriptId: s.manuscriptId });
    expect(getUnit(db, s.unitId, s.tr)).toMatchObject({ textId, selfCertainty: 'not_understood' });
    call('units.updateText', { unitId: s.unitId, textLayerId: s.tr, text: 'edited translation' });
    call('units.updateText', { unitId: s.unitId, textLayerId: s.tr, text: '' });
    expect(getUnit(db, s.unitId, s.tr)).toMatchObject({
      textId,
      text: '',
      selfCertainty: 'not_understood',
    });
    call('units.updateText', { unitId: s.unitId, textLayerId: s.tr, text: 'edited translation' });
    const packed = exportDesktopJyt(db);
    closeDesktopSession(sessionId);
    const reopened = openDesktopSession(dir, [dir]);
    expect(getUnit(requireDesktopSession(reopened.sessionId).db, s.unitId, s.tr)).toMatchObject({
      textId,
      selfCertainty: 'not_understood',
    });
    const importedDir = join(folder(), 'certainty-import');
    importDesktopJyt(importedDir, packed);
    const imported = openProject(importedDir);
    expect(getUnit(imported.db, s.unitId, s.tr)).toMatchObject({
      textId,
      text: 'edited translation',
      selfCertainty: 'not_understood',
    });
    expect(getUnit(imported.db, s.unitId, s.tx)!.selfCertainty).toBe('certain');
    imported.close();
  });

  it('adds independent notes to empty translation cards atomically, retries once, edits one, and reopens', () => {
    const dir = folder();
    const { sessionId } = openDesktopSession(dir, [dir]);
    const s = seed(sessionId);
    const second = callDesktopSession(sessionId, 'units.create', {
      layerId: s.tx,
      startMs: 1500,
      endMs: 2000,
      text: 'b',
    }) as { id: string };
    const call = (method: string, args: Record<string, unknown>) =>
      callDesktopSession(sessionId, method as never, args as never);
    const input = {
      unitIds: [s.unitId, second.id],
      textLayerId: s.tr,
      action: 'add',
      content: { zh: '核对尾音', en: 'check ending' },
      operationId: 'batch-notes',
    };
    const made = call('notes.editUnits', input) as {
      id: string;
      unitTextId: string;
      unitId: string;
    }[];
    expect(made).toHaveLength(2);
    expect(made[0]!.id).not.toBe(made[1]!.id);
    expect(call('notes.editUnits', input)).toEqual(made);
    const db = requireDesktopSession(sessionId).db;
    expect(made.map((note) => getUnit(db, note.unitId, s.tr)!.textId)).toEqual(
      made.map((note) => note.unitTextId),
    );
    call('units.undo', { manuscriptId: s.manuscriptId });
    expect(call('notes.list', { manuscriptId: s.manuscriptId })).toEqual([]);
    expect(getUnit(db, s.unitId, s.tr)!.textId).not.toBeNull();
    call('units.redo', { manuscriptId: s.manuscriptId });
    expect(
      (call('notes.list', { manuscriptId: s.manuscriptId }) as { id: string }[])
        .map((note) => note.id)
        .sort(),
    ).toEqual(made.map((note) => note.id).sort());
    call('notes.editUnits', {
      unitIds: [s.unitId],
      textLayerId: s.tr,
      action: 'update',
      noteId: made[0]!.id,
      content: { zh: '已核对', en: 'check ending' },
    });
    call('units.undo', { manuscriptId: s.manuscriptId });
    expect(call('notes.list', { unitId: s.unitId })).toMatchObject([
      { content: { zh: '核对尾音', en: 'check ending' } },
    ]);
    call('units.redo', { manuscriptId: s.manuscriptId });
    closeDesktopSession(sessionId);
    const reopened = openDesktopSession(dir, [dir]);
    expect(
      callDesktopSession(reopened.sessionId, 'notes.list', { unitId: s.unitId }),
    ).toMatchObject([{ id: made[0]!.id, content: { zh: '已核对', en: 'check ending' } }]);
  });

  it('inherits certainty only on nonempty split sides and merges each layer with NULL before the lowest mark', () => {
    const dir = folder();
    const { sessionId } = openDesktopSession(dir, [dir]);
    const s = seed(sessionId);
    const call = (method: string, args: Record<string, unknown>) =>
      callDesktopSession(sessionId, method as never, args as never);
    const db = requireDesktopSession(sessionId).db;
    call('units.updateText', { unitId: s.unitId, textLayerId: s.tr, text: 'hello' });
    call('units.setCertainty', { unitIds: [s.unitId], textLayerId: s.tx, value: 'certain' });
    call('units.setCertainty', { unitIds: [s.unitId], textLayerId: s.tr, value: 'not_understood' });
    const preview = call('units.splitPreview', { unitId: s.unitId }) as { baseline: string };
    const split = call('units.split', {
      unitId: s.unitId,
      time: 500,
      baseline: preview.baseline,
      formalCuts: [
        { layerId: s.tx, cutIndex: 1 },
        { layerId: s.tr, cutIndex: 0 },
      ],
    }) as { left: { id: string }; right: { id: string } };
    expect(getUnit(db, split.left.id, s.tx)).toMatchObject({ text: 'k', selfCertainty: 'certain' });
    expect(getUnit(db, split.right.id, s.tx)).toMatchObject({
      text: 'a',
      selfCertainty: 'certain',
    });
    expect(getUnit(db, split.left.id, s.tr)).toMatchObject({ text: '', selfCertainty: null });
    expect(getUnit(db, split.right.id, s.tr)).toMatchObject({
      text: 'hello',
      selfCertainty: 'not_understood',
    });
    call('units.undo', { manuscriptId: s.manuscriptId });
    const second = call('units.create', {
      layerId: s.tx,
      startMs: 1000,
      endMs: 2000,
      text: 'ma',
    }) as { id: string };
    call('units.setCertainty', { unitIds: [second.id], textLayerId: s.tx, value: 'certain' });
    expect(() =>
      call('units.setCertainty', {
        unitIds: [s.unitId, 'missing'],
        textLayerId: s.tx,
        value: 'uncertain',
      }),
    ).toThrow('unit is missing');
    expect(getUnit(db, s.unitId, s.tx)!.selfCertainty).toBe('certain');
    const joined = call('units.merge', { keepId: s.unitId, removeId: second.id }) as { id: string };
    expect(getUnit(db, joined.id, s.tx)!.selfCertainty).toBe('certain');
    expect(getUnit(db, joined.id, s.tr)!.selfCertainty).toBeNull();
    call('units.undo', { manuscriptId: s.manuscriptId });
    call('units.setCertainty', { unitIds: [second.id], textLayerId: s.tr, value: 'certain' });
    const marked = call('units.merge', { keepId: s.unitId, removeId: second.id }) as { id: string };
    expect(getUnit(db, marked.id, s.tr)!.selfCertainty).toBe('not_understood');
  });

  it('projects a host unit onto a linked layer as an empty text without a row', () => {
    const dir = folder();
    const { sessionId } = openDesktopSession(dir, [dir]);
    const s = seed(sessionId);
    expect(
      callDesktopSession(sessionId, 'layers.listLinks', { manuscriptId: s.manuscriptId }),
    ).toEqual([
      { layerId: s.tr, hostLayerId: s.tx, linkType: 'free', isPreferred: true, sortOrder: 0 },
    ]);
    const projected = listUnits(requireDesktopSession(sessionId).db, s.tr);
    expect(projected).toHaveLength(1);
    expect(projected[0]).toMatchObject({
      id: s.unitId,
      layerId: s.tx,
      textLayerId: s.tr,
      text: '',
      textId: null,
      confidence: null,
    });
    expect(listUnits(requireDesktopSession(sessionId).db, s.loose)).toEqual([]);
    expect(textRows(sessionId, s.unitId).map((row) => row.layer_id)).toEqual([s.tx]);
  });

  it('keeps text, draft, receipt, and undo apart for two layers of one unit, across reopen', () => {
    const dir = folder();
    const { sessionId } = openDesktopSession(dir, [dir]);
    const s = seed(sessionId);
    callDesktopSession(sessionId, 'units.putTextDraft', {
      unitId: s.unitId,
      rawInput: 'kax',
      baseBody: 'ka',
    });
    callDesktopSession(sessionId, 'units.putTextDraft', {
      unitId: s.unitId,
      textLayerId: s.tr,
      rawInput: 'hello',
      baseBody: '',
    });
    const saved = callDesktopSession(sessionId, 'units.updateText', {
      unitId: s.unitId,
      textLayerId: s.tr,
      text: 'hello',
      operationId: 'op-tr',
    }) as { text: string; textLayerId: string };
    expect(saved).toMatchObject({ text: 'hello', textLayerId: s.tr });
    expect(textRows(sessionId, s.unitId)).toEqual(
      [
        { layer_id: s.tx, body: 'ka' },
        { layer_id: s.tr, body: 'hello' },
      ].sort((a, b) => a.layer_id.localeCompare(b.layer_id)),
    );
    expect(
      callDesktopSession(sessionId, 'units.readTextDraft', { unitId: s.unitId, textLayerId: s.tr }),
    ).toBeNull();
    expect(
      callDesktopSession(sessionId, 'units.readTextDraft', { unitId: s.unitId }),
    ).toMatchObject({ rawInput: 'kax', textLayerId: s.tx });
    expect(listUnits(requireDesktopSession(sessionId).db, s.tx)[0]).toMatchObject({
      text: 'ka',
      draftText: 'kax',
    });
    expect(listUnits(requireDesktopSession(sessionId).db, s.tr)[0]).toMatchObject({
      text: 'hello',
      draftText: null,
    });
    expect(
      callDesktopSession(sessionId, 'units.inspectTextSave', {
        operationId: 'op-tr',
        unitId: s.unitId,
        textLayerId: s.tr,
        text: 'hello',
      }),
    ).toBe('committed');
    expect(
      callDesktopSession(sessionId, 'units.inspectTextSave', {
        operationId: 'op-tr',
        unitId: s.unitId,
        text: 'hello',
      }),
    ).not.toBe('committed');

    requireDesktopSession(sessionId)
      .db.prepare('UPDATE units SET confidence = ? WHERE id = ?')
      .run(0.42, s.unitId);
    closeDesktopSession(sessionId);
    const reopened = openProject(dir);
    expect(listUnits(reopened.db, s.tr)[0]).toMatchObject({
      text: 'hello',
      textLayerId: s.tr,
      confidence: 0.42,
    });
    expect(getUnit(reopened.db, s.unitId)?.confidence).toBe(0.42);
    expect(listUnits(reopened.db, s.tx)[0]).toMatchObject({ text: 'ka', textLayerId: s.tx });
    reopened.close();

    const again = openDesktopSession(dir, [dir]);
    callDesktopSession(again.sessionId, 'units.updateText', {
      unitId: s.unitId,
      textLayerId: s.tr,
      text: 'hi',
    });
    callDesktopSession(again.sessionId, 'units.undoText', {});
    expect(textRows(again.sessionId, s.unitId).find((row) => row.layer_id === s.tr)?.body).toBe(
      'hello',
    );
    expect(textRows(again.sessionId, s.unitId).find((row) => row.layer_id === s.tx)?.body).toBe(
      'ka',
    );
  });

  it('clears a linked text while retaining its identity through undo', () => {
    const dir = folder();
    const { sessionId } = openDesktopSession(dir, [dir]);
    const s = seed(sessionId);
    callDesktopSession(sessionId, 'units.updateText', {
      unitId: s.unitId,
      textLayerId: s.tr,
      text: 'hello',
    });
    const cleared = callDesktopSession(sessionId, 'units.updateText', {
      unitId: s.unitId,
      textLayerId: s.tr,
      text: '',
    }) as { text: string; textId: string | null };
    expect(cleared).toMatchObject({ text: '' });
    expect(cleared.textId).not.toBeNull();
    expect(new Set(textRows(sessionId, s.unitId).map((row) => row.layer_id))).toEqual(
      new Set([s.tx, s.tr]),
    );
    callDesktopSession(sessionId, 'units.undoText', {});
    expect(textRows(sessionId, s.unitId).find((row) => row.layer_id === s.tr)?.body).toBe('hello');
  });

  it('refuses text on a layer that is not linked to the unit host', () => {
    const dir = folder();
    const { sessionId } = openDesktopSession(dir, [dir]);
    const s = seed(sessionId);
    expect(() =>
      callDesktopSession(sessionId, 'units.updateText', {
        unitId: s.unitId,
        textLayerId: s.loose,
        text: 'x',
      }),
    ).toThrow('unit text layer is not linked to its unit');
    expect(() =>
      requireDesktopSession(sessionId)
        .db.prepare(
          `INSERT INTO unit_texts (id, unit_id, layer_id, role, body, updated_at)
           VALUES ('raw', ?, ?, 'translation', 'x', 't')`,
        )
        .run(s.unitId, s.loose),
    ).toThrow('unit text layer is not linked to its unit');
  });

  it('carries links and linked text through JYT, and purge removes the links', () => {
    const dir = folder();
    const { sessionId } = openDesktopSession(dir, [dir]);
    const s = seed(sessionId);
    callDesktopSession(sessionId, 'units.updateText', {
      unitId: s.unitId,
      textLayerId: s.tr,
      text: 'hello',
    });
    const packed = exportDesktopJyt(requireDesktopSession(sessionId).db);
    closeDesktopSession(sessionId);

    const destDir = join(folder(), 'restored');
    importDesktopJyt(destDir, packed);
    const dest = openProject(destDir);
    expect(dest.db.prepare('SELECT layer_id, host_layer_id FROM layer_links').all()).toEqual([
      { layer_id: s.tr, host_layer_id: s.tx },
    ]);
    expect(listUnits(dest.db, s.tr)[0]).toMatchObject({ text: 'hello', textLayerId: s.tr });

    deleteManuscript(dest.db, s.manuscriptId);
    const past = '2020-01-01T00:00:00.000Z';
    dest.db
      .prepare('UPDATE manuscripts SET reminder_shown_at = ?, retain_until = ? WHERE id = ?')
      .run(past, past, s.manuscriptId);
    purgeManuscript(dest.db, s.manuscriptId);
    expect(dest.db.prepare('SELECT COUNT(*) AS n FROM layer_links').get()).toEqual({ n: 0 });
    expect(dest.db.prepare('SELECT COUNT(*) AS n FROM unit_texts').get()).toEqual({ n: 0 });
    dest.close();
  });

  it('keeps a created subdivision inside a host parent and gives it the parent speaker', () => {
    const dir = folder();
    const { sessionId } = openDesktopSession(dir, [dir]);
    const s = seed(sessionId);
    const speaker = callDesktopSession(sessionId, 'speakers.create', {
      operationId: globalThis.crypto.randomUUID(),
      name: 'A',
    }) as {
      id: string;
    };
    requireDesktopSession(sessionId)
      .db.prepare('UPDATE units SET speaker_id = ? WHERE id = ?')
      .run(speaker.id, s.unitId);
    const sub = (
      callDesktopSession(sessionId, 'layers.create', {
        manuscriptId: s.manuscriptId,
        key: 'sub',
        name: { zh: 'sub' },
        tierType: 'time-subdivision',
        contentType: 'transcription',
        hosts: [{ hostLayerId: s.tx }],
      }) as { id: string }
    ).id;
    const create = (extra: Record<string, unknown>) =>
      callDesktopSession(sessionId, 'units.create', { layerId: sub, text: '', ...extra }) as {
        speakerId: string | null;
        parentUnitId: string | null;
      };
    expect(() => create({ startMs: 100, endMs: 400 })).toThrow(
      'time subdivision needs a parent on its host layer',
    );
    expect(() => create({ startMs: 800, endMs: 1200, parentUnitId: s.unitId })).toThrow(
      'time subdivision is outside its parent',
    );
    const created = create({ startMs: 100, endMs: 400, parentUnitId: s.unitId });
    expect(created).toMatchObject({ speakerId: speaker.id, parentUnitId: s.unitId });
  });

  it('keeps skip processing across close and reopen', () => {
    const dir = folder();
    const { sessionId } = openDesktopSession(dir, [dir]);
    const s = seed(sessionId);
    expect(listUnits(requireDesktopSession(sessionId).db, s.tx)[0]).toMatchObject({
      skipProcessing: false,
    });
    callDesktopSession(sessionId, 'units.setSkipProcessing', { unitId: s.unitId, skip: true });
    closeDesktopSession(sessionId);
    const reopened = openProject(dir);
    expect(getUnit(reopened.db, s.unitId)?.skipProcessing).toBe(true);
    reopened.close();
    const again = openDesktopSession(dir, [dir]);
    callDesktopSession(again.sessionId, 'units.setSkipProcessing', {
      unitId: s.unitId,
      skip: false,
    });
    expect(getUnit(requireDesktopSession(again.sessionId).db, s.unitId)?.skipProcessing).toBe(
      false,
    );
  });

  it('keeps a layer note on the same text identity after clearing, undo and reopen', () => {
    const dir = folder();
    const { sessionId } = openDesktopSession(dir, [dir]);
    const s = seed(sessionId);
    const original = getUnit(requireDesktopSession(sessionId).db, s.unitId)!;
    callDesktopSession(sessionId, 'notes.create', {
      anchor: { kind: 'unit_text', unitTextId: original.textId! },
      content: { zh: '保留备注' },
    });
    callDesktopSession(sessionId, 'units.updateText', { unitId: s.unitId, text: '' });
    expect(getUnit(requireDesktopSession(sessionId).db, s.unitId)?.textId).toBe(original.textId);
    callDesktopSession(sessionId, 'units.undo', { manuscriptId: s.manuscriptId });
    expect(getUnit(requireDesktopSession(sessionId).db, s.unitId)).toMatchObject({
      textId: original.textId,
      text: 'ka',
    });
    closeDesktopSession(sessionId);
    const reopened = openProject(dir);
    expect(getUnit(reopened.db, s.unitId)?.textId).toBe(original.textId);
    expect(
      reopened.db.prepare("SELECT unit_text_id FROM notes WHERE attachment = 'active'").all(),
    ).toEqual([{ unit_text_id: original.textId }]);
    reopened.close();
  });

  it('keeps an empty noted carrier after its last recording is removed and text edits are undone', async () => {
    const dir = folder();
    const { sessionId } = openDesktopSession(dir, [dir]);
    const s = seed(sessionId);
    const call = (method: string, args: Record<string, unknown> = {}) =>
      callDesktopSession(sessionId, method, args);
    const pair = call('recordings.createPair', {
      hostLayerId: s.tx,
      kind: 'oral',
      audioName: { und: 'Oral' },
      textName: { und: 'Text' },
    }) as { audioLayerId: string };
    const clip = (await call('recordings.attach', {
      unitId: s.unitId,
      layerId: pair.audioLayerId,
      mimeType: 'audio/wav',
      bytes: Buffer.from('clip'),
      operationId: 'carrier-clip',
    })) as { audioId: string };
    call('notes.editUnits', {
      unitIds: [s.unitId],
      textLayerId: pair.audioLayerId,
      action: 'add',
      content: { und: 'Keep empty carrier' },
    });
    const read = () => getUnit(requireDesktopSession(sessionId).db, s.unitId, pair.audioLayerId)!;
    const textId = read().textId;
    expect(textId).not.toBeNull();
    await call('recordings.detach', {
      unitId: s.unitId,
      layerId: pair.audioLayerId,
      audioId: clip.audioId,
    });
    expect(read()).toMatchObject({ textId, text: '' });
    call('units.updateText', {
      unitId: s.unitId,
      textLayerId: pair.audioLayerId,
      text: 'temporary',
    });
    call('units.undo', { manuscriptId: s.manuscriptId });
    expect(read()).toMatchObject({ textId, text: '' });
    call('reopen');
    expect(read()).toMatchObject({ textId, text: '' });
    expect(call('recordings.list', { layerId: pair.audioLayerId })).toEqual([]);
    expect(call('notes.list', { unitId: s.unitId })).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ unitTextId: textId, attachment: 'active' }),
      ]),
    );
  });

  it('sets three mixed skip values atomically and restores them in one step without replaying receipts', () => {
    const dir = folder();
    const { sessionId } = openDesktopSession(dir, [dir]);
    const s = seed(sessionId);
    const second = callDesktopSession(sessionId, 'units.create', {
      layerId: s.tx,
      startMs: 1000,
      endMs: 2000,
      text: 'second',
    }) as { id: string };
    const third = callDesktopSession(sessionId, 'units.create', {
      layerId: s.tx,
      startMs: 2000,
      endMs: 3000,
      text: 'third',
    }) as { id: string };
    callDesktopSession(sessionId, 'units.setSkipProcessing', { unitId: second.id, skip: true });
    const unitIds = [s.unitId, second.id, third.id];
    const read = () =>
      unitIds.map((id) => getUnit(requireDesktopSession(sessionId).db, id)?.skipProcessing);
    const input = { unitIds, skip: true, operationId: 'three-skip' };
    callDesktopSession(sessionId, 'units.setManySkipProcessing', input);
    callDesktopSession(sessionId, 'units.setManySkipProcessing', input);
    expect(read()).toEqual([true, true, true]);
    callDesktopSession(sessionId, 'units.undo', { manuscriptId: s.manuscriptId });
    expect(read()).toEqual([false, true, false]);
    // A no-op preserves the redo branch.
    callDesktopSession(sessionId, 'units.setSkipProcessing', { unitId: second.id, skip: true });
    callDesktopSession(sessionId, 'units.redo', { manuscriptId: s.manuscriptId });
    expect(read()).toEqual([true, true, true]);
    expect(() =>
      callDesktopSession(sessionId, 'units.setManySkipProcessing', {
        unitIds: [s.unitId, 'missing'],
        skip: false,
      }),
    ).toThrow('unit is missing');
    expect(read()).toEqual([true, true, true]);
    closeDesktopSession(sessionId);
    const reopened = openProject(dir);
    expect(unitIds.map((id) => getUnit(reopened.db, id)?.skipProcessing)).toEqual([
      true,
      true,
      true,
    ]);
    reopened.close();
  });

  it('undoes and redoes skip processing without changing the body, across reopen', () => {
    const dir = folder();
    const { sessionId } = openDesktopSession(dir, [dir]);
    const s = seed(sessionId);
    callDesktopSession(sessionId, 'units.setSkipProcessing', { unitId: s.unitId, skip: true });
    callDesktopSession(sessionId, 'units.undo', { manuscriptId: s.manuscriptId });
    expect(getUnit(requireDesktopSession(sessionId).db, s.unitId)).toMatchObject({
      skipProcessing: false,
      text: 'ka',
    });
    callDesktopSession(sessionId, 'units.redo', { manuscriptId: s.manuscriptId });
    closeDesktopSession(sessionId);
    const reopened = openProject(dir);
    expect(getUnit(reopened.db, s.unitId)).toMatchObject({ skipProcessing: true, text: 'ka' });
    reopened.close();
  });
});
