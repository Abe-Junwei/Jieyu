import { prepareUnitTextEdit } from './unitTextIdentity';
import { putUnitTextDraft } from './textSave';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { callDesktopFixture as callDesktopSession } from '../../test/desktopLayerFixture';
import { storeAttachmentFile } from './attachments';
import { splitUnit, undoSplit } from './unitSplit';
import { insertTextAudio, audiosOfUnit } from './unitTextAudios';
import { setFieldValue } from './customFields';
import {
  closeDesktopSession,
  desktopSessionFolder,
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from './projectSession';
import { getAnalysisRoot } from './units';

const roots: string[] = [];

function open() {
  const dir = mkdtempSync(join(tmpdir(), 'jieyu-unit-split-'));
  roots.push(dir);
  writeFileSync(join(dir, 'a.wav'), '');
  return openDesktopSession(dir, [dir]);
}

afterEach(() => {
  resetDesktopSessions();
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots.length = 0;
});

function seed(
  sessionId: string,
  end = 2000,
): { unitId: string; layerId: string; manuscriptId: string } {
  const media = callDesktopSession(sessionId, 'media.create', {
    relpath: 'a.wav',
    sha256: 'aa',
    duration: 4,
  }) as { id: string };
  const manuscript = callDesktopSession(sessionId, 'manuscripts.create', {
    title: { und: '文稿' },
    mediaId: media.id,
  }) as { id: string };
  const layer = callDesktopSession(sessionId, 'layers.create', {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { zh: '转写' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  const unit = callDesktopSession(sessionId, 'units.create', {
    layerId: layer.id,
    startMs: 0,
    endMs: end,
    text: '原文句子',
  }) as { id: string };
  return { unitId: unit.id, layerId: layer.id, manuscriptId: manuscript.id };
}

describe('unit split', () => {
  it('keeps pending source range review on both halves and through undo, redo, and reopen', () => {
    const { sessionId } = open();
    const { unitId, manuscriptId } = seed(sessionId);
    const { db } = requireDesktopSession(sessionId);
    db.prepare('UPDATE units SET source_range_review_required = 1 WHERE id = ?').run(unitId);
    const split = callDesktopSession(sessionId, 'units.split', {
      unitId,
      time: 1000,
      operationId: 'split-review',
    }) as { left: { id: string }; right: { id: string } };
    const checkHalves = (activeSession: string) => {
      for (const { id } of [split.left, split.right]) {
        expect(callDesktopSession(activeSession, 'units.get', { id })).toMatchObject({
          sourceRangeReviewRequired: true,
        });
      }
    };
    checkHalves(sessionId);
    callDesktopSession(sessionId, 'units.undo', { manuscriptId });
    expect(callDesktopSession(sessionId, 'units.get', { id: unitId })).toMatchObject({
      sourceRangeReviewRequired: true,
    });
    callDesktopSession(sessionId, 'units.redo', { manuscriptId });
    checkHalves(sessionId);
    const folder = desktopSessionFolder(sessionId);
    closeDesktopSession(sessionId);
    checkHalves(openDesktopSession(folder, [folder]).sessionId);
  });

  it('moves the original text row onto the right when the cut is at the start', () => {
    const session = open();
    const { unitId } = seed(session.sessionId);
    const db = requireDesktopSession(session.sessionId).db;
    const textId = (
      db.prepare('SELECT id FROM unit_texts WHERE unit_id = ?').get(unitId) as { id: string }
    ).id;
    const split = callDesktopSession(session.sessionId, 'units.split', {
      unitId,
      time: 1000,
      cutIndex: 0,
      rawInput: '原文句子',
    }) as { left: { id: string; text: string }; right: { id: string; text: string } };
    expect(split.right.text).toBe('原文句子');
    expect(split.left.text).toBe('');
    expect(
      (db.prepare('SELECT unit_id FROM unit_texts WHERE id = ?').get(textId) as { unit_id: string })
        .unit_id,
    ).toBe(split.right.id);
  });

  it('keeps the transcription graph when the cut is on the translation layer', () => {
    const session = open();
    const { unitId, layerId, manuscriptId } = seed(session.sessionId);
    callDesktopSession(session.sessionId, 'analysis.segmentWords', { unitId });
    const translation = (
      callDesktopSession(session.sessionId, 'layers.create', {
        manuscriptId,
        key: 'tl',
        name: { zh: '翻译' },
        tierType: 'symbolic-association',
        contentType: 'translation',
        hosts: [{ hostLayerId: layerId }],
      }) as { id: string }
    ).id;
    callDesktopSession(session.sessionId, 'units.updateText', {
      unitId,
      textLayerId: translation,
      text: '翻译句子',
    });
    const split = callDesktopSession(session.sessionId, 'units.split', {
      unitId,
      time: 1000,
      textLayerId: translation,
      cutIndex: 2,
      rawInput: '翻译句子',
    }) as { left: { id: string }; right: { id: string } };
    const db = requireDesktopSession(session.sessionId).db;
    expect(getAnalysisRoot(db, split.left.id)?.graph?.text).toBe('原文句子');
    expect(getAnalysisRoot(db, split.right.id)?.graph ?? null).toBeNull();
    expect(
      db
        .prepare('SELECT body FROM unit_texts WHERE unit_id = ? AND layer_id = ?')
        .get(split.left.id, layerId),
    ).toMatchObject({ body: '原文句子' });
    expect(
      db
        .prepare('SELECT body FROM unit_texts WHERE unit_id = ? AND layer_id = ?')
        .get(split.right.id, translation),
    ).toMatchObject({ body: '句子' });
  });

  it('returns the stored ids when the same split receipt is sent again', () => {
    const session = open();
    const { unitId, layerId } = seed(session.sessionId);
    const first = callDesktopSession(session.sessionId, 'units.split', {
      unitId,
      time: 1000,
      operationId: 'split-once',
    }) as { left: { id: string }; right: { id: string } };
    const again = callDesktopSession(session.sessionId, 'units.split', {
      unitId,
      time: 1000,
      operationId: 'split-once',
    }) as { left: { id: string }; right: { id: string } };
    expect(again).toMatchObject({ left: { id: first.left.id }, right: { id: first.right.id } });
    const db = requireDesktopSession(session.sessionId).db;
    expect(
      (
        db.prepare('SELECT COUNT(*) AS n FROM units WHERE layer_id = ?').get(layerId) as {
          n: number;
        }
      ).n,
    ).toBe(2);
  });

  it('writes nothing when the draft base no longer matches the stored text', () => {
    const session = open();
    const { unitId } = seed(session.sessionId);
    callDesktopSession(session.sessionId, 'units.putTextDraft', {
      unitId,
      rawInput: '未存',
      baseBody: '原文句子',
    });
    const db = requireDesktopSession(session.sessionId).db;
    db.prepare('UPDATE unit_texts SET body = ? WHERE unit_id = ?').run('已改', unitId);
    expect(() =>
      callDesktopSession(session.sessionId, 'units.split', { unitId, time: 1000 }),
    ).toThrow('text draft conflicts');
    expect(callDesktopSession(session.sessionId, 'units.get', { id: unitId })).toMatchObject({
      endMs: 2000,
      text: '已改',
    });
  });

  it('splits a straddling child and rejects one that would be shorter than 10 milliseconds', () => {
    const session = open();
    const { unitId, layerId, manuscriptId } = seed(session.sessionId);
    const sub = (
      callDesktopSession(session.sessionId, 'layers.create', {
        manuscriptId,
        key: 'sub',
        name: { zh: '细分' },
        tierType: 'time-subdivision',
        contentType: 'transcription',
        hosts: [{ hostLayerId: layerId }],
      }) as { id: string }
    ).id;
    const child = (startMs: number, endMs: number) =>
      (
        callDesktopSession(session.sessionId, 'units.create', {
          layerId: sub,
          parentUnitId: unitId,
          startMs,
          endMs,
          text: '子',
        }) as { id: string }
      ).id;
    const leftChild = child(100, 400);
    const rightChild = child(1600, 1900);
    const across = child(400, 1600);
    const split = callDesktopSession(session.sessionId, 'units.split', {
      unitId,
      time: 1000,
    }) as { left: { id: string }; right: { id: string } };
    const db = requireDesktopSession(session.sessionId).db;
    const parentOf = (id: string) =>
      (
        db.prepare('SELECT parent_unit_id FROM units WHERE id = ?').get(id) as {
          parent_unit_id: string;
        }
      ).parent_unit_id;
    expect(parentOf(leftChild)).toBe(split.left.id);
    expect(parentOf(rightChild)).toBe(split.right.id);
    expect(callDesktopSession(session.sessionId, 'units.get', { id: across })).toBeNull();
    const pieces = db
      .prepare(
        'SELECT parent_unit_id, start_ms, end_ms FROM units WHERE layer_id = ? ORDER BY start_ms',
      )
      .all(sub) as { parent_unit_id: string; start_ms: number; end_ms: number }[];
    expect(pieces).toEqual([
      { parent_unit_id: split.left.id, start_ms: 100, end_ms: 400 },
      { parent_unit_id: split.left.id, start_ms: 400, end_ms: 1000 },
      { parent_unit_id: split.right.id, start_ms: 1000, end_ms: 1600 },
      { parent_unit_id: split.right.id, start_ms: 1600, end_ms: 1900 },
    ]);

    const tight = open();
    const again = seed(tight.sessionId);
    const tightSub = (
      callDesktopSession(tight.sessionId, 'layers.create', {
        manuscriptId: again.manuscriptId,
        key: 'sub',
        name: { zh: '细分' },
        tierType: 'time-subdivision',
        contentType: 'transcription',
        hosts: [{ hostLayerId: again.layerId }],
      }) as { id: string }
    ).id;
    callDesktopSession(tight.sessionId, 'units.create', {
      layerId: tightSub,
      parentUnitId: again.unitId,
      startMs: 995,
      endMs: 1005,
      text: '窄',
    });
    expect(() =>
      callDesktopSession(tight.sessionId, 'units.split', { unitId: again.unitId, time: 1000 }),
    ).toThrow('split point is outside the unit');
    expect(callDesktopSession(tight.sessionId, 'units.get', { id: again.unitId })).toMatchObject({
      endMs: 2000,
    });
  });

  it('reuses the split ids on redo and refuses undo after a note or speaker change', () => {
    const session = open();
    const { unitId } = seed(session.sessionId);
    const split = callDesktopSession(session.sessionId, 'units.split', {
      unitId,
      time: 1000,
      operationId: 'split-redo',
    }) as { left: { id: string }; right: { id: string } };
    expect(callDesktopSession(session.sessionId, 'units.undo', {})).toMatchObject({ id: unitId });
    const redone = callDesktopSession(session.sessionId, 'units.redo', {}) as {
      id: string;
    };
    expect(redone.id).toBe(split.left.id);
    const db = requireDesktopSession(session.sessionId).db;
    const ids = (
      db
        .prepare(`SELECT new_id FROM unit_span_maps WHERE operation_id = ? ORDER BY new_id`)
        .all('split-redo') as { new_id: string }[]
    ).map((row) => row.new_id);
    expect(ids).toEqual([split.left.id, split.right.id].sort());
    const projectId = (db.prepare('SELECT id FROM project').get() as { id: string }).id;
    const place = db
      .prepare(
        `SELECT layers.manuscript_id AS manuscriptId
         FROM units JOIN layers ON layers.id = units.layer_id
         WHERE units.id = ?`,
      )
      .get(split.left.id) as { manuscriptId: string };
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO notes (
         id, anchor_kind, project_id, manuscript_id, unit_id, content_json, created_at, updated_at
       ) VALUES (?, 'unit', ?, ?, ?, ?, ?, ?)`,
    ).run('added-note', projectId, place.manuscriptId, split.left.id, '{"zh":"后加"}', now, now);
    expect(() => callDesktopSession(session.sessionId, 'units.undo', {})).toThrow(
      'unit split undo is stale',
    );

    const speakerSession = open();
    const spoken = seed(speakerSession.sessionId);
    const speaker = callDesktopSession(speakerSession.sessionId, 'speakers.create', {
      operationId: globalThis.crypto.randomUUID(),
      name: '甲',
    }) as { id: string };
    const spokenSplit = callDesktopSession(speakerSession.sessionId, 'units.split', {
      unitId: spoken.unitId,
      time: 1000,
    }) as { left: { id: string } };
    requireDesktopSession(speakerSession.sessionId)
      .db.prepare('UPDATE units SET speaker_id = ? WHERE id = ?')
      .run(speaker.id, spokenSplit.left.id);
    expect(() => callDesktopSession(speakerSession.sessionId, 'units.undo', {})).toThrow(
      'unit split undo is stale',
    );
  });

  it('keeps a dictionary link through a clearing split, a reopen, and undo', () => {
    const session = open();
    const linked = linkWord(session.sessionId);
    callDesktopSession(session.sessionId, 'units.split', {
      unitId: linked.unitId,
      time: 1000,
      cutIndex: 2,
      rawInput: '原文句子',
    });
    expect(linkRow(session.sessionId, linked.linkId)).toEqual({
      id: linked.linkId,
      attachment: 'detached',
      target_id: linked.tokenId,
    });
    const dir = desktopSessionFolder(session.sessionId);
    closeDesktopSession(session.sessionId);
    const again = openDesktopSession(dir, [dir]);
    expect(linkRow(again.sessionId, linked.linkId)).toEqual({
      id: linked.linkId,
      attachment: 'detached',
      target_id: linked.tokenId,
    });

    const undoSession = open();
    const undoLinked = linkWord(undoSession.sessionId);
    callDesktopSession(undoSession.sessionId, 'units.split', {
      unitId: undoLinked.unitId,
      time: 1000,
      cutIndex: 2,
      rawInput: '原文句子',
    });
    expect(callDesktopSession(undoSession.sessionId, 'units.undo', {})).toMatchObject({
      id: undoLinked.unitId,
    });
    expect(linkRow(undoSession.sessionId, undoLinked.linkId)).toEqual({
      id: undoLinked.linkId,
      attachment: 'active',
      target_id: undoLinked.tokenId,
    });
  });

  it('refuses to undo a split after a new segment field changes', () => {
    const session = open();
    const { unitId } = seed(session.sessionId);
    const field = callDesktopSession(session.sessionId, 'customFields.createDefinition', {
      targetType: 'unit',
      name: { zh: '注' },
      fieldType: 'text',
    }) as { id: string };
    const split = callDesktopSession(session.sessionId, 'units.split', {
      unitId,
      time: 1000,
    }) as { left: { id: string } };
    setFieldValue(requireDesktopSession(session.sessionId).db, {
      definitionId: field.id,
      targetType: 'unit',
      targetId: split.left.id,
      value: '后改',
      expectedRevision: 1,
    });
    expect(() => callDesktopSession(session.sessionId, 'units.undo', {})).toThrow(
      'unit split undo is stale',
    );
    const db = requireDesktopSession(session.sessionId).db;
    expect(
      db
        .prepare(
          `SELECT value_json FROM custom_field_values
           WHERE target_type = 'unit' AND target_id = ? AND definition_id = ?`,
        )
        .get(split.left.id, field.id),
    ).toEqual({ value_json: JSON.stringify('后改') });
    expect(callDesktopSession(session.sessionId, 'units.get', { id: unitId })).toBeNull();
    expect(callDesktopSession(session.sessionId, 'units.get', { id: split.left.id })).toMatchObject(
      {
        id: split.left.id,
      },
    );
  });

  it('keeps a straddling child draft on its new left and closes the sort gap on undo', () => {
    const session = open();
    const { unitId, layerId, manuscriptId } = seed(session.sessionId);
    const later = (
      callDesktopSession(session.sessionId, 'units.create', {
        layerId,
        startMs: 2000,
        endMs: 2400,
        text: '后',
      }) as { id: string }
    ).id;
    const sub = (
      callDesktopSession(session.sessionId, 'layers.create', {
        manuscriptId,
        key: 'sub',
        name: { zh: '细分' },
        tierType: 'time-subdivision',
        contentType: 'transcription',
        hosts: [{ hostLayerId: layerId }],
      }) as { id: string }
    ).id;
    const child = (
      callDesktopSession(session.sessionId, 'units.create', {
        layerId: sub,
        parentUnitId: unitId,
        startMs: 400,
        endMs: 1600,
        text: '子',
      }) as { id: string }
    ).id;
    const db = requireDesktopSession(session.sessionId).db;
    putUnitTextDraft(db, {
      ...prepareUnitTextEdit(db, child, sub),
      unitId: child,
      textLayerId: sub,
      rawInput: '子改',
    });
    const sortOf = (id: string) =>
      (db.prepare('SELECT sort_order FROM units WHERE id = ?').get(id) as { sort_order: number })
        .sort_order;
    const laterSort = sortOf(later);
    const rootSort = sortOf(unitId);
    callDesktopSession(session.sessionId, 'units.split', { unitId, time: 1000 });
    const leftChild = db
      .prepare('SELECT id FROM units WHERE layer_id = ? AND start_ms = 400')
      .get(sub) as { id: string };
    expect(
      db.prepare('SELECT unit_id, raw_input FROM unit_text_drafts WHERE layer_id = ?').get(sub),
    ).toEqual({ unit_id: leftChild.id, raw_input: '子改' });
    expect(callDesktopSession(session.sessionId, 'units.undo', {})).toMatchObject({ id: unitId });
    expect(sortOf(unitId)).toBe(rootSort);
    expect(sortOf(later)).toBe(laterSort);
    expect(
      db.prepare('SELECT unit_id, raw_input FROM unit_text_drafts WHERE layer_id = ?').get(sub),
    ).toEqual({ unit_id: child, raw_input: '子改' });
  });
});

function linkWord(sessionId: string): { unitId: string; tokenId: string; linkId: string } {
  const { unitId } = seed(sessionId);
  const words = callDesktopSession(sessionId, 'analysis.segmentWords', { unitId }) as {
    id: string;
  }[];
  const tokenId = words[0]?.id;
  if (tokenId === undefined) throw new Error('word missing');
  callDesktopSession(sessionId, 'lexicon.createLinkedEntry', {
    targetId: tokenId,
    headword: 'word',
    translation: '词',
  });
  const link = requireDesktopSession(sessionId)
    .db.prepare('SELECT id FROM token_lexeme_links WHERE target_id = ? AND attachment = ?')
    .get(tokenId, 'active') as { id: string } | undefined;
  if (link === undefined) throw new Error('link missing');
  return { unitId, tokenId, linkId: link.id };
}

describe('unit split recordings', () => {
  function attachFive(sessionId: string, unitId: string) {
    const db = requireDesktopSession(sessionId).db;
    const textId = (
      db.prepare('SELECT id FROM unit_texts WHERE unit_id = ?').get(unitId) as { id: string }
    ).id;
    for (let i = 1; i <= 5; i++) {
      const file = storeAttachmentFile(db, desktopSessionFolder(sessionId), {
        kind: 'audio',
        mimeType: 'audio/wav',
        bytes: Buffer.from(`take-${i}`),
        operationId: `take-${i}`,
      });
      insertTextAudio(db, {
        id: randomUUID(),
        unit_text_id: textId,
        file_id: file.fileId,
        position: i,
      });
    }
    return audiosOfUnit(db, unitId);
  }

  it.each([0, 2, 4])(
    'keeps five recordings left at text cut %i through undo, redo and reopen',
    (cutIndex) => {
      const session = open();
      const { unitId, layerId } = seed(session.sessionId);
      const db = requireDesktopSession(session.sessionId).db;
      const original = attachFive(session.sessionId, unitId);
      const split = callDesktopSession(session.sessionId, 'units.split', {
        unitId,
        time: 1000,
        textLayerId: layerId,
        cutIndex,
      }) as { left: { id: string }; right: { id: string }; recordingCount: number };
      const expected = original.map(({ id, file_id, position }) => ({ id, file_id, position }));
      const check = (sessionId: string) => {
        const connection = requireDesktopSession(sessionId).db;
        expect(
          audiosOfUnit(connection, split.left.id).map(({ id, file_id, position }) => ({
            id,
            file_id,
            position,
          })),
        ).toEqual(expected);
        expect(audiosOfUnit(connection, split.right.id)).toEqual([]);
      };
      expect(split.recordingCount).toBe(5);
      check(session.sessionId);
      callDesktopSession(session.sessionId, 'units.undo', {});
      expect(audiosOfUnit(db, unitId)).toEqual(original);
      callDesktopSession(session.sessionId, 'units.redo', {});
      check(session.sessionId);
      const dir = desktopSessionFolder(session.sessionId);
      closeDesktopSession(session.sessionId);
      const reopened = openDesktopSession(dir, [dir]);
      check(reopened.sessionId);
      const reopenedDb = requireDesktopSession(reopened.sessionId).db;
      for (const [index, clip] of original.entries()) {
        const file = reopenedDb
          .prepare('SELECT relpath FROM attachment_files WHERE id = ?')
          .get(clip.file_id) as { relpath: string };
        expect(readFileSync(join(dir, file.relpath), 'utf8')).toBe(`take-${index + 1}`);
      }
      expect(
        callDesktopSession(reopened.sessionId, 'units.get', { id: split.left.id }),
      ).toMatchObject({ text: '原文句子'.slice(0, cutIndex) });
      expect(
        callDesktopSession(reopened.sessionId, 'units.get', { id: split.right.id }),
      ).toMatchObject({ text: '原文句子'.slice(cutIndex) });
    },
  );

  it('keeps an empty recording carrier on the left', () => {
    const session = open();
    const { unitId } = seed(session.sessionId);
    const db = requireDesktopSession(session.sessionId).db;
    const original = attachFive(session.sessionId, unitId);
    callDesktopSession(session.sessionId, 'units.updateText', { unitId, text: '' });
    const split = callDesktopSession(session.sessionId, 'units.split', { unitId, time: 1000 }) as {
      left: { id: string };
      right: { id: string };
    };
    expect(audiosOfUnit(db, split.left.id)).toEqual(original);
    expect(audiosOfUnit(db, split.right.id)).toEqual([]);
  });

  it('keeps all recordings left when splitting a merged segment again', () => {
    const session = open();
    const { unitId, layerId } = seed(session.sessionId);
    const db = requireDesktopSession(session.sessionId).db;
    const original = attachFive(session.sessionId, unitId);
    const next = callDesktopSession(session.sessionId, 'units.create', {
      layerId,
      startMs: 2000,
      endMs: 3000,
      text: '后文',
    }) as { id: string };
    const merged = callDesktopSession(session.sessionId, 'units.merge', {
      keepId: unitId,
      removeId: next.id,
    }) as { id: string };
    const split = callDesktopSession(session.sessionId, 'units.split', {
      unitId: merged.id,
      time: 2000,
      cutIndex: 0,
    }) as { left: { id: string }; right: { id: string } };
    expect(audiosOfUnit(db, split.left.id).map((row) => row.file_id)).toEqual(
      original.map((row) => row.file_id),
    );
    expect(audiosOfUnit(db, split.right.id)).toEqual([]);
  });

  it.each(['delete', 'reorder', 'replace'])(
    'rejects undo after recording %s without writing',
    (change) => {
      const session = open();
      const { unitId } = seed(session.sessionId);
      const db = requireDesktopSession(session.sessionId).db;
      attachFive(session.sessionId, unitId);
      const split = splitUnit(db, { unitId, time: 1000 });
      const rows = audiosOfUnit(db, split.left.id);
      if (change === 'delete')
        db.prepare('DELETE FROM unit_text_audios WHERE id = ?').run(rows[0]!.id);
      if (change === 'reorder') {
        db.prepare('DELETE FROM unit_text_audios WHERE id = ?').run(rows[0]!.id);
        db.prepare('UPDATE unit_text_audios SET position = 1 WHERE id = ?').run(rows[4]!.id);
        insertTextAudio(db, { ...rows[0]!, position: 5 });
      }
      if (change === 'replace') {
        const file = storeAttachmentFile(db, desktopSessionFolder(session.sessionId), {
          kind: 'audio',
          mimeType: 'audio/wav',
          bytes: Buffer.from('replacement'),
          operationId: 'replacement',
        });
        db.prepare('UPDATE unit_text_audios SET file_id = ? WHERE id = ?').run(
          file.fileId,
          rows[0]!.id,
        );
      }
      const after = audiosOfUnit(db, split.left.id);
      expect(() => undoSplit(db, split.undo)).toThrow('unit split undo is stale');
      expect(audiosOfUnit(db, split.left.id)).toEqual(after);
    },
  );

  it('refuses undo after a new recording is attached', () => {
    const session = open();
    const { unitId } = seed(session.sessionId);
    const db = requireDesktopSession(session.sessionId).db;
    const split = splitUnit(db, { unitId, time: 1000 });
    const textId = (
      db.prepare('SELECT id FROM unit_texts WHERE unit_id = ?').get(split.left.id) as {
        id: string;
      }
    ).id;
    const clip = storeAttachmentFile(db, desktopSessionFolder(session.sessionId), {
      kind: 'audio',
      mimeType: 'audio/wav',
      bytes: Buffer.from('new-take'),
      operationId: 'split-take',
    });
    insertTextAudio(db, {
      id: randomUUID(),
      unit_text_id: textId,
      file_id: clip.fileId,
      position: 1,
    });
    expect(() => undoSplit(db, split.undo)).toThrow('unit split undo is stale');
    expect(db.prepare('SELECT id FROM units WHERE id = ?').get(split.left.id)).toEqual({
      id: split.left.id,
    });
    expect(
      db.prepare('SELECT file_id FROM unit_text_audios WHERE unit_text_id = ?').get(textId),
    ).toEqual({ file_id: clip.fileId });
  });
});

function linkRow(
  sessionId: string,
  linkId: string,
): { id: string; attachment: string; target_id: string } | undefined {
  return requireDesktopSession(sessionId)
    .db.prepare('SELECT id, attachment, target_id FROM token_lexeme_links WHERE id = ?')
    .get(linkId) as { id: string; attachment: string; target_id: string } | undefined;
}

it('rejects split undo after a same-text draft changes provenance', () => {
  const { sessionId } = open();
  const { unitId, manuscriptId } = seed(sessionId);
  const draft = { unitId, baseBody: '原文句子', rawInput: '保留草稿' };
  callDesktopSession(sessionId, 'units.putTextDraft', draft);
  const split = callDesktopSession(sessionId, 'units.split', { unitId, time: 1000 }) as {
    left: { id: string };
  };
  const db = requireDesktopSession(sessionId).db;
  const provenance = JSON.stringify({ source: 'test' });
  db.prepare('UPDATE unit_text_drafts SET provenance_json = ? WHERE unit_id = ?').run(
    provenance,
    split.left.id,
  );
  expect(() => callDesktopSession(sessionId, 'units.undo', { manuscriptId })).toThrow('stale');
  expect(
    callDesktopSession(sessionId, 'units.readTextDraft', { unitId: split.left.id }),
  ).toMatchObject({
    rawInput: draft.rawInput,
    provenanceJson: provenance,
    matchesCurrent: true,
  });
});

it('refuses to redo a split over a new draft and retains it after reopening', () => {
  const { sessionId } = open();
  const { unitId, manuscriptId } = seed(sessionId);
  callDesktopSession(sessionId, 'units.split', { unitId, time: 1000 });
  callDesktopSession(sessionId, 'units.undo', { manuscriptId });
  const draft = { unitId, baseBody: '原文句子', rawInput: '撤销后新写' };
  callDesktopSession(sessionId, 'units.putTextDraft', draft);
  expect(() => callDesktopSession(sessionId, 'units.redo', { manuscriptId })).toThrow('stale');
  const root = desktopSessionFolder(sessionId);
  closeDesktopSession(sessionId);
  const reopened = openDesktopSession(root, [root]);
  expect(callDesktopSession(reopened.sessionId, 'units.readTextDraft', { unitId })).toMatchObject({
    ...draft,
    matchesCurrent: true,
  });
});

it('keeps the old draft basis for review when replaying a split', () => {
  const { sessionId } = open();
  const { unitId, manuscriptId } = seed(sessionId);
  const draft = { unitId, baseBody: '原文句子', rawInput: '原有草稿' };
  callDesktopSession(sessionId, 'units.putTextDraft', draft);
  const read = (id: string) => callDesktopSession(sessionId, 'units.readTextDraft', { unitId: id });
  const split = callDesktopSession(sessionId, 'units.split', { unitId, time: 1000 }) as {
    left: { id: string };
  };
  expect(read(split.left.id)).toMatchObject({ matchesCurrent: true });
  callDesktopSession(sessionId, 'units.undo', { manuscriptId });
  expect(read(unitId)).toMatchObject({ ...draft, matchesCurrent: false });
  callDesktopSession(sessionId, 'units.redo', { manuscriptId });
  expect(read(split.left.id)).toMatchObject({ rawInput: draft.rawInput, matchesCurrent: false });
});

it('keeps a current spelling draft editable after a plain split and reopen', () => {
  const { sessionId } = open();
  const { unitId, layerId, manuscriptId } = seed(sessionId);
  const spelling = callDesktopSession(sessionId, 'layers.create', {
    manuscriptId,
    key: 'spelling',
    name: { zh: '拼音' },
    tierType: 'symbolic-association',
    contentType: 'transcription',
    hosts: [{ hostLayerId: layerId }],
  }) as { id: string };
  const target = { unitId, textLayerId: spelling.id };
  callDesktopSession(sessionId, 'units.updateText', { ...target, text: 'ka' });
  callDesktopSession(sessionId, 'units.putTextDraft', {
    ...target,
    baseBody: 'ka',
    rawInput: 'kaa',
  });
  const split = callDesktopSession(sessionId, 'units.split', { unitId, time: 1000 }) as {
    left: { id: string };
    right: { id: string };
  };
  const root = desktopSessionFolder(sessionId);
  closeDesktopSession(sessionId);
  const reopened = openDesktopSession(root, [root]);
  const read = (id: string) =>
    callDesktopSession(reopened.sessionId, 'units.readTextDraft', { ...target, unitId: id });
  expect(read(split.left.id)).toMatchObject({
    rawInput: 'kaa',
    baseBody: 'ka',
    matchesCurrent: true,
  });
  expect(read(split.right.id)).toBeNull();
  callDesktopSession(reopened.sessionId, 'units.updateText', {
    ...target,
    unitId: split.left.id,
    text: 'kaa',
  });
  expect(read(split.left.id)).toBeNull();
});

it('splits each official spelling and preserves its whole draft on the left across reopen', () => {
  const session = open();
  const { unitId, layerId, manuscriptId } = seed(session.sessionId);
  const spelling = callDesktopSession(session.sessionId, 'layers.create', {
    manuscriptId,
    key: 'spelling',
    name: { zh: '拼音' },
    tierType: 'symbolic-association',
    contentType: 'transcription',
    hosts: [{ hostLayerId: layerId }],
  }) as { id: string };
  callDesktopSession(session.sessionId, 'units.updateText', {
    unitId,
    textLayerId: spelling.id,
    text: 'ka la',
  });
  callDesktopSession(session.sessionId, 'units.putTextDraft', {
    unitId,
    textLayerId: spelling.id,
    rawInput: 'ka laa',
    baseBody: 'ka la',
  });
  const preview = callDesktopSession(session.sessionId, 'units.splitPreview', { unitId }) as {
    baseline: string;
  };
  const input = {
    unitId,
    time: 1000,
    textLayerId: layerId,
    baseline: preview.baseline,
    formalCuts: [
      { layerId, cutIndex: 2 },
      { layerId: spelling.id, cutIndex: 2 },
    ],
  };
  callDesktopSession(session.sessionId, 'units.putTextDraft', {
    unitId,
    textLayerId: spelling.id,
    rawInput: 'ka laaa',
    baseBody: 'ka la',
  });
  expect(() => callDesktopSession(session.sessionId, 'units.split', input)).toThrow(
    'split base changed',
  );
  callDesktopSession(session.sessionId, 'units.putTextDraft', {
    unitId,
    textLayerId: spelling.id,
    rawInput: 'ka laa',
    baseBody: 'ka la',
  });
  input.baseline = (
    callDesktopSession(session.sessionId, 'units.splitPreview', { unitId }) as { baseline: string }
  ).baseline;
  const split = callDesktopSession(session.sessionId, 'units.split', input) as {
    left: { id: string };
    right: { id: string };
  };
  const rows = callDesktopSession(session.sessionId, 'units.list', { layerId: spelling.id }) as {
    text: string;
    draftText: string | null;
  }[];
  expect(rows.map((row) => row.text)).toEqual(['ka', ' la']);
  expect(rows[0]?.draftText).toBe('ka laa');
  expect(
    callDesktopSession(session.sessionId, 'units.readTextDraft', {
      unitId: split.left.id,
      textLayerId: spelling.id,
    }),
  ).toMatchObject({ baseBody: 'ka la', rawInput: 'ka laa' });
  expect(() =>
    callDesktopSession(session.sessionId, 'units.updateText', {
      unitId: split.left.id,
      textLayerId: spelling.id,
      text: 'ka laa',
    }),
  ).toThrow('text draft conflicts');
  callDesktopSession(session.sessionId, 'units.updateText', {
    unitId: split.left.id,
    textLayerId: spelling.id,
    text: 'ka laa',
    operationId: 'resolve-split-draft',
    resolveDraft: { baseBody: 'ka la', currentBody: 'ka', rawInput: 'ka laa' },
  });
  callDesktopSession(session.sessionId, 'units.undo', { manuscriptId });
  expect(
    callDesktopSession(session.sessionId, 'units.readTextDraft', {
      unitId: split.left.id,
      textLayerId: spelling.id,
    }),
  ).toMatchObject({ rawInput: 'ka laa', baseBody: 'ka la' });
  callDesktopSession(session.sessionId, 'units.undo', { manuscriptId });
  expect(
    (
      callDesktopSession(session.sessionId, 'units.list', { layerId: spelling.id }) as {
        text: string;
        draftText: string;
      }[]
    )[0],
  ).toMatchObject({ text: 'ka la', draftText: 'ka laa' });
  callDesktopSession(session.sessionId, 'units.redo', { manuscriptId });
  const root = desktopSessionFolder(session.sessionId);
  closeDesktopSession(session.sessionId);
  const reopened = openDesktopSession(root, [root]);
  expect(
    (
      callDesktopSession(reopened.sessionId, 'units.list', { layerId: spelling.id }) as {
        text: string;
        draftText: string;
      }[]
    )[0],
  ).toMatchObject({ text: 'ka', draftText: 'ka laa' });
});

it('splits an untimed segment at a character index and restores it on undo', () => {
  const session = open();
  const { layerId, manuscriptId } = seed(session.sessionId);
  const unitId = (
    callDesktopSession(session.sessionId, 'units.create', {
      layerId,
      startMs: null,
      endMs: null,
      text: '甲乙丙',
    }) as { id: string }
  ).id;
  const split = callDesktopSession(session.sessionId, 'units.split', {
    unitId,
    cutIndex: 1,
    rawInput: '甲乙丙',
  }) as {
    left: { id: string; text: string; startMs: number | null; endMs: number | null };
    right: { id: string; text: string; startMs: number | null; endMs: number | null };
  };
  expect(split.left).toMatchObject({ text: '甲', startMs: null, endMs: null });
  expect(split.right).toMatchObject({ text: '乙丙', startMs: null, endMs: null });
  callDesktopSession(session.sessionId, 'units.undo', { manuscriptId });
  expect(callDesktopSession(session.sessionId, 'units.get', { id: unitId })).toMatchObject({
    text: '甲乙丙',
    startMs: null,
    endMs: null,
  });
  callDesktopSession(session.sessionId, 'units.redo', { manuscriptId });
  expect(callDesktopSession(session.sessionId, 'units.get', { id: split.left.id })).toMatchObject({
    text: '甲',
    startMs: null,
    endMs: null,
  });
});

it('assigns untimed children by layer display order when layer ids sort the other way', () => {
  const session = open();
  const { layerId, manuscriptId } = seed(session.sessionId);
  const parentId = (
    callDesktopSession(session.sessionId, 'units.create', {
      layerId,
      startMs: null,
      endMs: null,
      text: '甲乙丙',
    }) as { id: string }
  ).id;
  const childLayer = (key: string) =>
    (
      callDesktopSession(session.sessionId, 'layers.create', {
        manuscriptId,
        key,
        name: { zh: key },
        tierType: 'time-subdivision',
        contentType: 'transcription',
        hosts: [{ hostLayerId: layerId }],
      }) as { id: string }
    ).id;
  const layerIds = [childLayer('sub-a'), childLayer('sub-b')].sort();
  const lexFirst = layerIds[0];
  const lexSecond = layerIds[1];
  if (lexFirst === undefined || lexSecond === undefined)
    throw new Error('expected two child layers');
  const db = requireDesktopSession(session.sessionId).db;
  db.prepare('UPDATE layers SET sort_order = ? WHERE id = ?').run(2, lexFirst);
  db.prepare('UPDATE layers SET sort_order = ? WHERE id = ?').run(1, lexSecond);
  expect(
    (
      db
        .prepare('SELECT id FROM layers WHERE id IN (?, ?) ORDER BY sort_order, id')
        .all(lexFirst, lexSecond) as { id: string }[]
    ).map((row) => row.id),
  ).toEqual([lexSecond, lexFirst]);
  const childOn = (childLayerId: string, text: string) =>
    (
      callDesktopSession(session.sessionId, 'units.create', {
        layerId: childLayerId,
        parentUnitId: parentId,
        startMs: null,
        endMs: null,
        text,
      }) as { id: string }
    ).id;
  const shownLater = childOn(lexFirst, '后');
  const shownFirst = childOn(lexSecond, '先');
  const preview = callDesktopSession(session.sessionId, 'units.splitPreview', {
    unitId: parentId,
  }) as { baseline: string; children: { id: string; layerId: string; text: string }[] };
  expect(preview.children).toEqual([
    { id: shownFirst, layerId: lexSecond, text: '先' },
    { id: shownLater, layerId: lexFirst, text: '后' },
  ]);
  const split = callDesktopSession(session.sessionId, 'units.split', {
    unitId: parentId,
    baseline: preview.baseline,
    childSplitIndex: 1,
    cutIndex: 1,
    rawInput: '甲乙丙',
  }) as { left: { id: string }; right: { id: string } };
  expect(callDesktopSession(session.sessionId, 'units.get', { id: shownFirst })).toMatchObject({
    parentUnitId: split.left.id,
    text: '先',
  });
  expect(callDesktopSession(session.sessionId, 'units.get', { id: shownLater })).toMatchObject({
    parentUnitId: split.right.id,
    text: '后',
  });
  expect(db.prepare('SELECT parent_unit_id FROM units WHERE id = ?').get(shownFirst)).toEqual({
    parent_unit_id: split.left.id,
  });
  expect(db.prepare('SELECT parent_unit_id FROM units WHERE id = ?').get(shownLater)).toEqual({
    parent_unit_id: split.right.id,
  });
  callDesktopSession(session.sessionId, 'units.undo', { manuscriptId });
  expect(callDesktopSession(session.sessionId, 'units.get', { id: shownFirst })).toMatchObject({
    parentUnitId: parentId,
  });
  expect(callDesktopSession(session.sessionId, 'units.get', { id: shownLater })).toMatchObject({
    parentUnitId: parentId,
  });
  callDesktopSession(session.sessionId, 'units.redo', { manuscriptId });
  const root = desktopSessionFolder(session.sessionId);
  closeDesktopSession(session.sessionId);
  const reopened = openDesktopSession(root, [root]);
  expect(callDesktopSession(reopened.sessionId, 'units.get', { id: shownFirst })).toMatchObject({
    parentUnitId: split.left.id,
  });
  expect(callDesktopSession(reopened.sessionId, 'units.get', { id: shownLater })).toMatchObject({
    parentUnitId: split.right.id,
  });
});

it('requires an explicit child boundary when splitting an untimed parent', () => {
  const session = open();
  const { layerId } = seed(session.sessionId, 2000);
  const unitId = (
    callDesktopSession(session.sessionId, 'units.create', {
      layerId,
      startMs: null,
      endMs: null,
      text: '甲乙丙',
    }) as { id: string }
  ).id;
  callDesktopSession(session.sessionId, 'units.create', {
    layerId,
    parentUnitId: unitId,
    startMs: null,
    endMs: null,
    text: '子',
  });
  expect(() =>
    callDesktopSession(session.sessionId, 'units.split', {
      unitId,
      cutIndex: 1,
      rawInput: '原文句子',
    }),
  ).toThrow('continuous child boundary');
});

it('assigns a stored interval to an untimed segment and undoes it', () => {
  const session = open();
  const { layerId, manuscriptId } = seed(session.sessionId);
  const unitId = (
    callDesktopSession(session.sessionId, 'units.create', {
      layerId,
      startMs: null,
      endMs: null,
      text: '无',
    }) as { id: string }
  ).id;
  expect(
    callDesktopSession(session.sessionId, 'units.assignTime', {
      unitId,
      startMs: 2100,
      endMs: 2500,
    }),
  ).toMatchObject({ id: unitId, startMs: 2100, endMs: 2500 });
  callDesktopSession(session.sessionId, 'units.undo', { manuscriptId });
  expect(callDesktopSession(session.sessionId, 'units.get', { id: unitId })).toMatchObject({
    startMs: null,
    endMs: null,
  });
  callDesktopSession(session.sessionId, 'units.redo', { manuscriptId });
  expect(callDesktopSession(session.sessionId, 'units.get', { id: unitId })).toMatchObject({
    startMs: 2100,
    endMs: 2500,
  });
});

it('rejects an assigned interval under 10 ms or outside the recording', () => {
  const session = open();
  const { layerId } = seed(session.sessionId);
  const unitId = (
    callDesktopSession(session.sessionId, 'units.create', {
      layerId,
      startMs: null,
      endMs: null,
      text: '无',
    }) as { id: string }
  ).id;
  expect(() =>
    callDesktopSession(session.sessionId, 'units.assignTime', {
      unitId,
      startMs: 0,
      endMs: 5,
    }),
  ).toThrow('edge span is under 10ms');
  expect(() =>
    callDesktopSession(session.sessionId, 'units.assignTime', {
      unitId,
      startMs: 0,
      endMs: 9000,
    }),
  ).toThrow('edge is outside the media');
  expect(callDesktopSession(session.sessionId, 'units.get', { id: unitId })).toMatchObject({
    startMs: null,
    endMs: null,
  });
});

it('uses 0 and false for right required fields, blocks stale plans and replays the captured values after default changes', () => {
  const { sessionId } = open();
  const { unitId, manuscriptId } = seed(sessionId);
  const db = requireDesktopSession(sessionId).db;
  const field = (fieldType: string, defaultValue: unknown, left: unknown) => {
    const { id } = callDesktopSession(sessionId, 'customFields.createDefinition', {
      targetType: 'unit',
      name: { und: fieldType },
      required: true,
      fieldType,
      defaultValue,
    }) as { id: string };
    setFieldValue(db, {
      definitionId: id,
      targetType: 'unit',
      targetId: unitId,
      value: left,
      expectedRevision: 1,
    });
    return id;
  };
  const count = field('number', 0, 3);
  const args = { unitId, time: 1000 };
  const preview = () =>
    callDesktopSession(sessionId, 'units.splitPreview', args) as {
      baseline: string;
      missingRightFields: unknown[];
    };
  const before = preview();
  const flag = field('boolean', false, true);
  expect(() =>
    callDesktopSession(sessionId, 'units.split', { ...args, baseline: before.baseline }),
  ).toThrow('split base changed');
  const { baseline, missingRightFields } = preview();
  expect(missingRightFields).toEqual([]);
  expect(() =>
    callDesktopSession(sessionId, 'units.split', {
      ...args,
      baseline,
      rightFieldValues: { [unitId]: { [count]: 42 } },
    }),
  ).toThrow('split base changed');
  const { left, right } = callDesktopSession(sessionId, 'units.split', { ...args, baseline }) as {
    left: { id: string };
    right: { id: string };
  };
  const check = (session: string) => {
    const read = (id: string, def: string) =>
      requireDesktopSession(session)
        .db.prepare(
          "SELECT value_json FROM custom_field_values WHERE target_type='unit' AND target_id=? AND definition_id=?",
        )
        .get(id, def);
    expect(read(left.id, count)).toEqual({ value_json: '3' });
    expect(read(left.id, flag)).toEqual({ value_json: 'true' });
    expect(read(right.id, count)).toEqual({ value_json: '0' });
    expect(read(right.id, flag)).toEqual({ value_json: 'false' });
  };
  check(sessionId);
  callDesktopSession(sessionId, 'units.undo', { manuscriptId });
  db.prepare(
    "UPDATE custom_field_definitions SET default_value_json='8',revision=revision+1 WHERE id=?",
  ).run(count);
  callDesktopSession(sessionId, 'units.redo', { manuscriptId });
  check(sessionId);
  const dir = desktopSessionFolder(sessionId);
  closeDesktopSession(sessionId);
  check(openDesktopSession(dir, [dir]).sessionId);
});

it('asks for a replacement when a reference default is stale and rechecks it before writing', () => {
  const { sessionId } = open();
  const { unitId, layerId } = seed(sessionId);
  const db = requireDesktopSession(sessionId).db;
  const other = callDesktopSession(sessionId, 'units.create', {
    layerId,
    startMs: 2000,
    endMs: 3000,
    text: 'ref',
  }) as { id: string };
  const value = { targetType: 'unit', targetId: other.id };
  const { id } = callDesktopSession(sessionId, 'customFields.createDefinition', {
    targetType: 'unit',
    name: { und: 'link' },
    required: true,
    fieldType: 'ref',
    targetTypes: ['unit'],
    cardinality: 'one',
    defaultValue: value,
  }) as { id: string };
  setFieldValue(db, {
    definitionId: id,
    targetType: 'unit',
    targetId: unitId,
    value,
    expectedRevision: 1,
  });
  const args = { unitId, time: 1000 };
  const preview = () =>
    callDesktopSession(sessionId, 'units.splitPreview', args) as {
      baseline: string;
      missingRightFields: unknown[];
    };
  const prior = preview();
  const missing = { targetType: 'unit', targetId: 'missing' };
  db.prepare('UPDATE custom_field_definitions SET default_value_json=? WHERE id=?').run(
    JSON.stringify(missing),
    id,
  );
  const { baseline, missingRightFields } = preview();
  expect(missingRightFields).toMatchObject([{ id }]);
  expect(() =>
    callDesktopSession(sessionId, 'units.split', { ...args, baseline: prior.baseline }),
  ).toThrow('split base changed');
  const run = (replacement: unknown) =>
    callDesktopSession(sessionId, 'units.split', {
      ...args,
      baseline,
      rightFieldValues: { [unitId]: { [id]: replacement } },
    });
  expect(() => run(missing)).toThrow();
  expect(() => run({ targetType: 'unit', targetId: unitId })).toThrow();
  expect(callDesktopSession(sessionId, 'units.get', { id: unitId })).toMatchObject({
    text: '原文句子',
    endMs: 2000,
  });
  expect(run(value)).toMatchObject({ right: { text: '' } });
});

it('preserves pre-existing missing values and fills each new right half independently across undo, redo and reopen', () => {
  const { sessionId } = open();
  const { unitId, layerId, manuscriptId } = seed(sessionId);
  const call = (method: string, input: unknown) => callDesktopSession(sessionId, method, input);
  const layer = call('layers.create', {
    manuscriptId,
    key: 'child',
    name: { und: 'child' },
    tierType: 'time-subdivision',
    contentType: 'transcription',
    hosts: [{ hostLayerId: layerId }],
  }) as { id: string };
  const child = call('units.create', {
    layerId: layer.id,
    parentUnitId: unitId,
    startMs: 200,
    endMs: 1800,
    text: 'child text',
  }) as { id: string };
  const { id } = call('customFields.createDefinition', {
    targetType: 'unit',
    fieldType: 'text',
    name: { und: 'required' },
    required: true,
  }) as { id: string };
  const count = (active: string) =>
    requireDesktopSession(active).db.prepare('SELECT count(*) AS n FROM units').get();
  const args = { unitId, time: 1000 };
  const preview = call(
    'units.splitPreview',
    args,
  ) as import('./unitSplitTextPlan').SplitTextPreview;
  expect(preview.missingRightUnits).toMatchObject([
    { unitId, text: '原文句子' },
    { unitId: child.id, layerName: { und: 'child' }, text: 'child text' },
  ]);
  // Cancel by abandoning the preview. A partial submission must also leave both originals untouched.
  expect(count(sessionId)).toEqual({ n: 2 });
  const { baseline } = preview;
  const one = { [unitId]: { [id]: 'root-right' } };
  expect(() => call('units.split', { ...args, baseline, rightFieldValues: one })).toThrow(
    'unit is missing a required field',
  );
  expect(count(sessionId)).toEqual({ n: 2 });
  expect(call('units.splitPreview', args)).toEqual(preview);
  const rightFieldValues = { ...one, [child.id]: { [id]: 'child-right' } };
  call('units.split', { ...args, baseline, rightFieldValues });
  const check = (active: string) => {
    const read = (target: string) =>
      requireDesktopSession(active)
        .db.prepare(
          "SELECT u.start_ms AS start,v.value_json AS val FROM units u LEFT JOIN custom_field_values v ON u.id=v.target_id AND v.target_type='unit' AND v.definition_id=? WHERE u.layer_id=? ORDER BY u.start_ms",
        )
        .all(id, target);
    expect(read(layerId)).toEqual([
      { start: 0, val: null },
      { start: 1000, val: '"root-right"' },
    ]);
    expect(read(layer.id)).toEqual([
      { start: 200, val: null },
      { start: 1000, val: '"child-right"' },
    ]);
  };
  check(sessionId);
  call('units.undo', { manuscriptId });
  expect(count(sessionId)).toEqual({ n: 2 });
  expect(call('units.get', { id: child.id })).toMatchObject({
    parentUnitId: unitId,
    text: 'child text',
  });
  call('units.redo', { manuscriptId });
  check(sessionId);
  const dir = desktopSessionFolder(sessionId);
  closeDesktopSession(sessionId);
  check(openDesktopSession(dir, [dir]).sessionId);
});

it('does not turn a live left reference into a missing one when the referenced source disappears', () => {
  const { sessionId } = open();
  const { unitId, layerId } = seed(sessionId);
  const other = callDesktopSession(sessionId, 'units.create', {
    layerId,
    startMs: 2000,
    endMs: 3000,
    text: 'ref',
  }) as { id: string };
  const { id } = callDesktopSession(sessionId, 'customFields.createDefinition', {
    targetType: 'unit',
    name: { und: 'link' },
    required: true,
    fieldType: 'ref',
    targetTypes: ['unit'],
    cardinality: 'one',
    defaultValue: { targetType: 'unit', targetId: other.id },
  }) as { id: string };
  setFieldValue(requireDesktopSession(sessionId).db, {
    definitionId: id,
    targetType: 'unit',
    targetId: unitId,
    value: { targetType: 'unit', targetId: unitId },
    expectedRevision: 1,
  });
  expect(() => callDesktopSession(sessionId, 'units.split', { unitId, time: 1000 })).toThrow(
    'unit is missing a required field',
  );
  expect(callDesktopSession(sessionId, 'units.get', { id: unitId })).toMatchObject({
    text: '原文句子',
    endMs: 2000,
  });
});
