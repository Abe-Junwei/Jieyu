import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { callDesktopFixture as callDesktopSession } from '../../test/desktopLayerFixture';
import {
  closeDesktopSession,
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from './projectSession';
import {
  assignSpeaker,
  clearSpeaker,
  readSpeakerAssignmentBasis,
  undoAssignSpeaker,
} from './speakerAssign';

const roots: string[] = [];

function folder(): string {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-speaker-assign-'));
  roots.push(root);
  writeFileSync(join(root, 'a.wav'), '');
  return root;
}

function open() {
  const dir = folder();
  return { dir, session: openDesktopSession(dir, [dir]) };
}

afterEach(() => {
  resetDesktopSessions();
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots.length = 0;
});

describe('speaker assign', () => {
  it('creates and assigns once, keeps the identity on undo, and reuses it on redo and reopen', () => {
    const { dir, session } = open();
    const left = seed(session.sessionId, 0, 1, '甲');
    const right = unit(session.sessionId, layerOf(session.sessionId, left), 1, 2, '乙');
    const invoke = (method: string, input: Record<string, unknown>) =>
      callDesktopSession(session.sessionId, method as never, input as never);
    expect(() =>
      invoke('speakers.createAndAssign', {
        name: '失败',
        unitIds: [left, 'missing'],
        operationId: 'bad-person',
        assignmentBasis: readSpeakerAssignmentBasis(requireDesktopSession(session.sessionId).db, {
          unitIds: [left, right],
        }),
      }),
    ).toThrow('unit is missing');
    expect(invoke('speakers.list', {})).toEqual([]);
    const request = {
      name: '阿达',
      unitIds: [left, right],
      operationId: 'new-person',
      assignmentBasis: readSpeakerAssignmentBasis(requireDesktopSession(session.sessionId).db, {
        unitIds: [left, right],
      }),
    };
    const made = invoke('speakers.createAndAssign', request) as { speaker: { id: string } };
    expect(invoke('speakers.createAndAssign', request)).toEqual(made);
    expect([speakerOf(session.sessionId, left), speakerOf(session.sessionId, right)]).toEqual([
      made.speaker.id,
      made.speaker.id,
    ]);
    invoke('units.undo', {});
    expect(speakerOf(session.sessionId, left)).toBeNull();
    expect(invoke('speakers.list', {})).toEqual([expect.objectContaining({ id: made.speaker.id })]);
    // Creating another directory entry must preserve the redo branch.
    invoke('speakers.create', { operationId: globalThis.crypto.randomUUID(), name: '白玛' });
    invoke('units.redo', {});
    expect(speakerOf(session.sessionId, right)).toBe(made.speaker.id);
    closeDesktopSession(session.sessionId);
    const again = openDesktopSession(dir, [dir]);
    expect(speakerOf(again.sessionId, left)).toBe(made.speaker.id);
    expect(callDesktopSession(again.sessionId, 'speakers.list', {})).toHaveLength(2);
  });

  it('rejects a cross-manuscript assignment without changing either unit or consuming history', () => {
    const { session } = open();
    const left = seed(session.sessionId, 0, 1, '甲');
    const manuscript = callDesktopSession(session.sessionId, 'manuscripts.create', {
      title: { und: '另一稿' },
    }) as { id: string };
    const layer = callDesktopSession(session.sessionId, 'layers.create', {
      manuscriptId: manuscript.id,
      key: 'other',
      name: { zh: '另一层' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    }) as { id: string };
    const right = unit(session.sessionId, layer.id, 0, 1, '乙');
    const speaker = callDesktopSession(session.sessionId, 'speakers.create', {
      operationId: globalThis.crypto.randomUUID(),
      name: '阿达',
    }) as {
      id: string;
    };
    expect(() =>
      callDesktopSession(session.sessionId, 'speakers.assign', {
        speakerId: speaker.id,
        unitIds: [left, right],
        operationId: 'two-manuscripts',
        assignmentBasis: readSpeakerAssignmentBasis(requireDesktopSession(session.sessionId).db, {
          unitIds: [left],
          speakerId: speaker.id,
        }),
      }),
    ).toThrow(/same manuscript|same layer/);
    expect(speakerOf(session.sessionId, left)).toBeNull();
    expect(speakerOf(session.sessionId, right)).toBeNull();
  });

  it('assigns every unit in one transaction and restores the previous ids', () => {
    const { session } = open();
    const left = seed(session.sessionId, 0, 1, '甲');
    const right = unit(session.sessionId, layerOf(session.sessionId, left), 1, 2, '乙');
    const speaker = callDesktopSession(session.sessionId, 'speakers.create', {
      operationId: globalThis.crypto.randomUUID(),
      name: '阿达',
    }) as {
      id: string;
    };
    const db = requireDesktopSession(session.sessionId).db;
    expect(() => assignSpeaker(db, { speakerId: speaker.id, unitIds: [left, 'missing'] })).toThrow(
      'unit is missing',
    );
    expect(speakerOf(session.sessionId, left)).toBeNull();

    expect(() =>
      assignSpeaker(db, { speakerId: speaker.id, unitIds: [left, right] }, () => {
        throw new Error('injected');
      }),
    ).toThrow('injected');
    expect(speakerOf(session.sessionId, left)).toBeNull();
    expect(speakerOf(session.sessionId, right)).toBeNull();

    const assigned = assignSpeaker(db, { speakerId: speaker.id, unitIds: [left, right] });
    expect(assigned.units.map((item) => item.speakerId)).toEqual([speaker.id, speaker.id]);
    undoAssignSpeaker(db, assigned.undo!);
    expect(speakerOf(session.sessionId, left)).toBeNull();
    expect(speakerOf(session.sessionId, right)).toBeNull();
    callDesktopSession(session.sessionId, 'reopen', {});
    expect(speakerOf(session.sessionId, left)).toBeNull();
  });

  it('leaves both rows when one unit changed later', () => {
    const { session } = open();
    const left = seed(session.sessionId, 0, 1, '甲');
    const right = unit(session.sessionId, layerOf(session.sessionId, left), 1, 2, '乙');
    const speaker = callDesktopSession(session.sessionId, 'speakers.create', {
      operationId: globalThis.crypto.randomUUID(),
      name: '阿达',
    }) as {
      id: string;
    };
    const db = requireDesktopSession(session.sessionId).db;
    const assigned = assignSpeaker(db, { speakerId: speaker.id, unitIds: [left, right] });
    db.prepare('UPDATE units SET speaker_id = NULL WHERE id = ?').run(left);
    expect(() => undoAssignSpeaker(db, assigned.undo!)).toThrow('speaker assign undo is stale');
    expect(speakerOf(session.sessionId, right)).toBe(speaker.id);
    expect(speakerOf(session.sessionId, left)).toBeNull();
  });
});

describe('speaker clear', () => {
  it('clears one card, undoes it, and rejects a write that would overlap', () => {
    const { session } = open();
    const left = seed(session.sessionId, 0, 2000, '甲');
    const layerId = layerOf(session.sessionId, left);
    const ada = callDesktopSession(session.sessionId, 'speakers.create', {
      operationId: globalThis.crypto.randomUUID(),
      name: '阿达',
    }) as {
      id: string;
    };
    const bai = callDesktopSession(session.sessionId, 'speakers.create', {
      operationId: globalThis.crypto.randomUUID(),
      name: '白玛',
    }) as {
      id: string;
    };
    const db = requireDesktopSession(session.sessionId).db;
    assignSpeaker(db, { speakerId: ada.id, unitIds: [left] });
    const right = unit(session.sessionId, layerId, 1000, 3000, '乙');
    assignSpeaker(db, { speakerId: bai.id, unitIds: [right] });
    expect(() => assignSpeaker(db, { speakerId: ada.id, unitIds: [right] })).toThrow(
      /same speaker intervals overlap/,
    );
    expect(speakerOf(session.sessionId, right)).toBe(bai.id);

    const cleared = clearSpeaker(db, { unitIds: [right] });
    expect(cleared.undo?.speakerId).toBeNull();
    undoAssignSpeaker(db, cleared.undo!);
    expect(speakerOf(session.sessionId, right)).toBe(bai.id);
    callDesktopSession(session.sessionId, 'speakers.clear', { unitIds: [right] });
    expect(callDesktopSession(session.sessionId, 'units.undo', {})).toEqual([
      expect.objectContaining({ id: right, speakerId: bai.id }),
    ]);
    callDesktopSession(session.sessionId, 'speakers.clear', { unitIds: [right] });
    expect(() => clearSpeaker(db, { unitIds: [left] })).toThrow(/same speaker intervals overlap/);
    expect(speakerOf(session.sessionId, left)).toBe(ada.id);
    expect(speakerOf(session.sessionId, right)).toBeNull();
  });
});

describe('session speaker assign', () => {
  it('undoes the batch across an unrelated catalog edit and clears history on reopen', () => {
    const { dir, session } = open();
    const left = seed(session.sessionId, 0, 1, '甲');
    const right = unit(session.sessionId, layerOf(session.sessionId, left), 1, 2, '乙');
    const speaker = callDesktopSession(session.sessionId, 'speakers.create', {
      operationId: globalThis.crypto.randomUUID(),
      name: '阿达',
    }) as {
      id: string;
    };
    callDesktopSession(session.sessionId, 'speakers.assign', {
      speakerId: speaker.id,
      unitIds: [left, right],
    });
    expect(callDesktopSession(session.sessionId, 'units.undo', {})).toEqual([
      expect.objectContaining({ id: left, speakerId: null }),
      expect.objectContaining({ id: right, speakerId: null }),
    ]);
    callDesktopSession(session.sessionId, 'units.undo', {});
    expect(callDesktopSession(session.sessionId, 'units.get', { id: right })).toBeNull();
    callDesktopSession(session.sessionId, 'units.redo', {});

    callDesktopSession(session.sessionId, 'speakers.assign', {
      speakerId: speaker.id,
      unitIds: [left, right],
    });
    const language = callDesktopSession(session.sessionId, 'catalog.ensureProjectDefinition', {
      name: { zh: '示例' },
      sourceType: 'user-custom',
      iso6393: 'eng',
    }) as { id: string };
    callDesktopSession(session.sessionId, 'catalog.updateLanguage', {
      id: language.id,
      locale: 'zh',
      value: '木雅',
    });
    callDesktopSession(session.sessionId, 'units.undo', {});
    expect(speakerOf(session.sessionId, left)).toBeNull();
    expect(speakerOf(session.sessionId, right)).toBeNull();
    callDesktopSession(session.sessionId, 'units.redo', {});
    expect(speakerOf(session.sessionId, left)).toBe(speaker.id);
    expect(speakerOf(session.sessionId, right)).toBe(speaker.id);

    requireDesktopSession(session.sessionId)
      .db.prepare('UPDATE units SET speaker_id = NULL WHERE id = ?')
      .run(left);
    callDesktopSession(session.sessionId, 'speakers.assign', {
      speakerId: speaker.id,
      unitIds: [left, right],
    });
    closeDesktopSession(session.sessionId);
    const again = openDesktopSession(dir, [dir]);
    expect(() => callDesktopSession(again.sessionId, 'units.undo', {})).toThrow(
      'unit text undo is empty',
    );
    expect(speakerOf(again.sessionId, right)).toBe(speaker.id);
  });
});

function seed(sessionId: string, start: number, end: number, text: string): string {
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
  return unit(sessionId, layer.id, start, end, text);
}

function unit(
  sessionId: string,
  layerId: string,
  start: number,
  end: number,
  text: string,
): string {
  return (
    callDesktopSession(sessionId, 'units.create', {
      layerId,
      startMs: start,
      endMs: end,
      text,
    }) as { id: string }
  ).id;
}

function layerOf(sessionId: string, unitId: string): string {
  return (callDesktopSession(sessionId, 'units.get', { id: unitId }) as { layerId: string })
    .layerId;
}

function speakerOf(sessionId: string, unitId: string): string | null {
  return (
    callDesktopSession(sessionId, 'units.get', { id: unitId }) as { speakerId: string | null }
  ).speakerId;
}
