import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createConfiguredProject } from './projectCreation';
import { callDesktopSession } from './desktopCall';
import { openDesktopSession, requireDesktopSession, resetDesktopSessions } from './projectSession';

it('refuses configured creation on the live format without changing project bytes or installing new tables', () => {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-configured-legacy-'));
  try {
    const { sessionId } = openDesktopSession(folder, [folder]);
    const db = requireDesktopSession(sessionId).db;
    const before = readFileSync(join(folder, 'project.sqlite'));
    expect(() =>
      callDesktopSession(sessionId, 'manuscripts.createConfigured', {
        operationId: 'not-ready',
        title: { und: 'Text' },
        mode: 'text',
        layerName: { und: 'Transcription' },
        defaultLanguageId: 'a',
        objectLanguages: [{ languageId: 'a' }],
        workingLanguages: [{ languageId: 'a' }],
      }),
    ).toThrow('configured creation requires format 37');
    expect(() => createConfiguredProject(db, {})).toThrow('configured creation requires format 37');
    expect(db.prepare('SELECT id FROM manuscripts').all()).toEqual([]);
    expect(
      db.prepare("SELECT name FROM sqlite_master WHERE name='project_languages'").all(),
    ).toEqual([]);
    expect(readFileSync(join(folder, 'project.sqlite'))).toEqual(before);
  } finally {
    resetDesktopSessions();
    rmSync(folder, { recursive: true, force: true });
  }
});
