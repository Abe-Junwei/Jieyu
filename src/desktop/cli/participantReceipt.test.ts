import Ajv from 'ajv';
import { expect, it } from 'vitest';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture, tempFolder } from '../../db/desktop/historyCoverage.fixture';
import { closeDesktopSession } from '../../db/desktop/projectSession';
import { receiptContext } from '../../db/desktop/editReceipts';
import { runCli } from './runCli';

it.each(['participants.create', 'speakers.create'])(
  'verifies a pre-validation %s receipt without reopening its write path',
  (command) => {
    const f = fixture(),
      userData = tempFolder('receipt-'),
      file = join(userData, 'request.json');
    const projectId = f.call<{ id: string }>('project.get').id;
    const operationId = 'legacy';
    const participant = command === 'participants.create';
    const request = participant
      ? {
          operationId,
          projectId,
          fields: { name: 'sample' },
          languages: [
            {
              id: 'row',
              languageId: null,
              externalLabel: 'X',
              relationship: 'native',
              fromChildhood: true,
              acquiredAge: null,
            },
          ],
        }
      : { operationId, name: 'sample' };
    const env = { version: '1', userData, logs: '', systemLocale: 'en-US' };
    const run = (status: number, payload: unknown, ...args: string[]) => {
      writeFileSync(file, JSON.stringify(payload));
      const response = runCli([command, f.folder, '--input', file, '--json', ...args], env);
      expect(response.exitCode).toBe(status);
      expect(response.stdout + response.stderr).not.toMatch(/historical|private-path/);
      return JSON.parse(response.stdout);
    };
    closeDesktopSession(f.sessionId);
    const { confirmation } = run(0, request);
    const committed = run(0, request, '--confirm', confirmation);
    f.reopen();
    // Simulate both the saved legacy field and the original payload bound to its receipt.
    const oldName = '/Users/private-path/legacy';
    const original = request.languages
      ? { ...request, languages: [{ ...request.languages[0], relationship: 'historical' }] }
      : { ...request, name: oldName };
    const schema = JSON.parse(
      runCli(['schema', participant ? 'cli.participantCreate' : 'cli.speakerCreate', '--json'], env)
        .stdout,
    ).capability;
    const ajv = new Ajv();
    expect(ajv.compile(schema.verifyInputSchema)(original)).toBe(true);
    expect(ajv.compile(schema.inputSchema)(original)).toBe(false);
    if (participant) f.db.prepare('UPDATE person_languages SET relationship=?').run('historical');
    else f.db.prepare('UPDATE speakers SET name=?').run(oldName);
    const { digest } = receiptContext(
      f.db,
      participant ? 'participantSave' : 'speakerCreate',
      original,
    );
    f.db.prepare('UPDATE edit_receipts SET digest=? WHERE operation_id=?').run(digest, operationId);
    f.reopen();
    expect(f.call('participants.directory')).toHaveLength(1);
    closeDesktopSession(f.sessionId);
    const bytes = () => readFileSync(join(f.folder, 'project.sqlite'));
    const before = bytes();
    expect(run(0, original, '--verify')).toEqual(committed);
    expect(run(6, request, '--verify').status).toBe('conflict');
    run(2, original);
    run(2, original, '--confirm', confirmation);
    expect(bytes().equals(before)).toBe(true);
  },
);
