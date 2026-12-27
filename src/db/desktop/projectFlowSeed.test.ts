import { seedCliMedia } from '../../test/desktopCliMediaFixture';
import { createHash, randomUUID } from 'node:crypto';
import { createConfiguredProject } from './projectCreation';
import { openProject } from './openProject';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { callDesktopSession } from './desktopCall';
import { openDesktopSession, resetDesktopSessions, requireDesktopSession } from './projectSession';

const outFile = process.env.JIEYU_DESKTOP_FLOW_OUT;

describe.skipIf(outFile === undefined)('desktop project flow seed', () => {
  // Real SQLite commits and file I/O exceed the unit-test default on Windows runners.
  it('writes a synthetic project and releases the folder lock', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'jieyu-m4c-'));
    const clip = wavSilence(2);
    const takeWav = wavSilence(1);
    writeFileSync(join(folder, 'clip.wav'), clip);
    try {
      const project = openProject(folder);
      const configured = createConfiguredProject(project.db, {
        encodingVersion: 1,
        operationId: randomUUID(),
        projectId: randomUUID(),
        authorizedTarget: folder,
        title: { und: 'Synthetic flow project' },
        objectLanguages: [{ languageId: 'flow-language' }],
        workingLanguages: [{ languageId: 'flow-language' }],
        newLanguages: [
          {
            draftId: 'flow-language',
            definition: { name: { und: 'Synthetic language' }, sourceType: 'user-custom' },
          },
        ],
      });
      const languageId = configured.objectLanguages[0]!.languageId;
      project.close();
      const session = openDesktopSession(folder, [folder]);
      const media = callDesktopSession(session.sessionId, 'media.create', {
        relpath: 'clip.wav',
        sha256: sha256(clip),
        duration: 2,
      }) as { id: string };
      // The Clip fixture exercises text-origin workflows; Take is a plain recording manuscript.
      const clipResult = callDesktopSession(session.sessionId, 'manuscripts.createConfigured', {
        operationId: randomUUID(),
        title: { und: 'Clip' },
        mode: 'text',
        layerName: { und: 'Transcription' },
        defaultLanguageId: languageId,
        objectLanguages: [{ languageId }],
        workingLanguages: [{ languageId }],
      }) as { manuscript: { id: string } };
      const manuscript = clipResult.manuscript;
      const layer = callDesktopSession(session.sessionId, 'layers.create', {
        manuscriptId: manuscript.id,
        key: 'tx',
        name: { und: 'Transcription' },
        tierType: 'time-aligned',
        contentType: 'transcription',
        languageId,
      }) as { id: string };
      const assetFor = (id: string) =>
        (
          requireDesktopSession(session.sessionId)
            .db.prepare('SELECT id FROM project_assets WHERE media_id=?')
            .get(id) as { id: string }
        ).id;
      const attach = { id: manuscript.id, assetId: assetFor(media.id) };
      const preview = callDesktopSession(
        session.sessionId,
        'manuscripts.attachMediaPreview',
        attach,
      ) as { baseline: string };
      callDesktopSession(session.sessionId, 'manuscripts.attachMedia', {
        ...attach,
        baseline: preview.baseline,
      });
      callDesktopSession(session.sessionId, 'units.create', {
        layerId: layer.id,
        startMs: 0,
        endMs: 400,
        text: 'one',
      });
      callDesktopSession(session.sessionId, 'units.create', {
        layerId: layer.id,
        startMs: 400,
        endMs: 800,
        text: 'two',
      });
      if (process.env.JIEYU_CONVERSION_SCALE === '1') {
        const { db } = requireDesktopSession(session.sessionId);
        const add = db.prepare(
          'INSERT INTO units(id,layer_id,sort_order,created_at,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)',
        );
        const put = db.prepare(
          "INSERT INTO unit_texts(id,unit_id,layer_id,role,body,updated_at) VALUES(?,?,?,'transcription',?,CURRENT_TIMESTAMP)",
        );
        db.transaction(() => {
          for (let i = 2; i < 5000; i++) {
            const id = randomUUID();
            add.run(id, layer.id, i + 1);
            put.run(randomUUID(), id, layer.id, 'one e\u0301𐐀 '.repeat(4));
          }
        })();
      }
      writeFileSync(join(folder, 'take.wav'), takeWav);
      const take = callDesktopSession(session.sessionId, 'media.create', {
        relpath: 'take.wav',
        sha256: sha256(takeWav),
        duration: 1,
      }) as { id: string };
      const takeResult = callDesktopSession(session.sessionId, 'manuscripts.createConfigured', {
        operationId: randomUUID(),
        title: { und: 'Take' },
        mode: 'recording',
        assetId: assetFor(take.id),
        layerName: { und: 'Transcription' },
        defaultLanguageId: languageId,
        objectLanguages: [{ languageId }],
        workingLanguages: [{ languageId }],
      }) as { manuscript: { id: string } };
      const takeLayer = callDesktopSession(session.sessionId, 'layers.create', {
        manuscriptId: takeResult.manuscript.id,
        key: 'tx',
        name: { und: 'Transcription' },
        tierType: 'time-aligned',
        contentType: 'transcription',
        languageId,
      }) as { id: string };
      const takeUnit = callDesktopSession(session.sessionId, 'units.create', {
        layerId: takeLayer.id,
        startMs: 300,
        endMs: 600,
        text: 'three',
      }) as { id: string };
      if (process.env.JIEYU_CLI_MEDIA_SEED === '1') {
        callDesktopSession(session.sessionId, 'naming.edit', {
          action: 'create',
          operationId: 'preset',
          name: 'Image',
          prefix: 'pic',
          nextNumber: 9,
        });
        await seedCliMedia(
          session.sessionId,
          takeResult.manuscript.id,
          takeLayer.id,
          takeUnit.id,
          wavSilence(0.25),
        );
      }
      const manuscripts = callDesktopSession(session.sessionId, 'manuscripts.list', {}) as Array<{
        title: Record<string, string>;
        textOrigin?: true;
      }>;
      expect(manuscripts.find((item) => item.title.und === 'Clip')?.textOrigin).toBe(true);
      expect(manuscripts.find((item) => item.title.und === 'Take')?.textOrigin).toBeUndefined();
      expect(manuscripts.map((item) => item.title.und).sort()).toEqual(['Clip', 'Take']);
      expect(existsSync(join(folder, 'clip.wav'))).toBe(true);
      expect(existsSync(join(folder, 'take.wav'))).toBe(true);
      resetDesktopSessions();
      writeFileSync(outFile ?? '', folder, 'utf8');
      expect(folder).toContain('jieyu-m4c-');
    } catch (error) {
      resetDesktopSessions();
      rmSync(folder, { recursive: true, force: true });
      throw error;
    }
  }, 120_000);
});

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function wavSilence(seconds: number): Buffer {
  const sampleRate = 8000;
  const dataSize = seconds * sampleRate * 2;
  const wav = Buffer.alloc(44 + dataSize);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + dataSize, 4);
  wav.write('WAVE', 8);
  wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(dataSize, 40);
  return wav;
}
