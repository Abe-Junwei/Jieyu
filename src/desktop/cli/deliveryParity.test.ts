import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import { expect, it } from 'vitest';
import { runCli } from './runCli';
import { desktopOperations, isDesktopOperation } from '../../db/desktop/operationContract';

const env = { version: '1', systemLocale: 'en-US', logs: '', userData: '' };
function request(...args: string[]) {
  const result = runCli([...args, '--json'], env);
  expect(result.exitCode, args.join(' ')).toBe(0);
  return JSON.parse(result.stdout);
}
const design = readFileSync('docs/execution/specs/desktop-cli-contract-access/design.md', 'utf8');
const covered = design
  .replaceAll('\r', '')
  .split('#### 已验收\n')[1]!
  .split('#### 受限待验')[0]!
  .split('\n')
  .filter((line) => /^\|[a-z]/.test(line))
  .map((line) => {
    const [, task, label, evidence] = line.split('|');
    if (!task || !label || !evidence) throw Error(line);
    return [task, label, evidence] as const;
  });

it('resolves every delivered outcome to a public contract and validates both examples', () => {
  const ajv = new Ajv({ strict: false, formats: { 'date-time': true } });
  const ids = new Set<string>();
  const matched = new Set<string>();
  for (const { id, command, domain } of request('capabilities').capabilities) {
    expect(ids.has(id), id).toBe(false);
    ids.add(id);
    const detail = request('schema', id).capability;
    expect(detail).toMatchObject({ id, command, domain, entry: 'cli' });
    const validate = ajv.compile(detail.inputSchema);
    expect(validate(detail.examples.valid), id).toBe(true);
    expect(validate(detail.examples.invalid), id).toBe(false);
    ajv.compile(detail.outputSchema);
    // The partial speaker path is tested separately, never full participant parity.
    if (id === 'cli.speakerCreate') {
      expect(command).toBe('speakers.create');
      continue;
    }
    const tasks = covered.filter(([task]) =>
      task.startsWith('cli.')
        ? task === id
        : task === 'participants.save#create'
          ? command === 'participants.create'
          : task.split(/[#/]/)[0] === command,
    );
    expect(tasks.length, id).toBeGreaterThan(0);
    for (const [task, , evidence] of tasks) {
      expect(matched.has(task), task).toBe(false);
      matched.add(task);
      expect(evidence, task).toMatch(/src\/desktop\/cli\/[\w.]+\.test\.ts/);
      if (evidence.startsWith('P2') || evidence.startsWith('P3')) {
        const key = task.split(/[#/]/)[0]!;
        if (!isDesktopOperation(key)) throw Error(task);
        const op = desktopOperations[key];
        if (evidence.startsWith('P2')) {
          expect(op.standaloneWrite, task).toMatchObject({
            method: key,
            receipt: detail.receipt,
            preview: 'required',
            operationId: 'required',
          });
          expect(detail, task).toMatchObject({
            preview: 'default',
            authorization: 'explicitConfirmation',
          });
        } else expect(op.query, task).toMatchObject({ id, command });
      }
      expect(detail.projectWrite, task).toBe(evidence.startsWith('P2'));
    }
  }
  expect([...matched].sort()).toEqual(covered.map(([id]) => id).sort());
});

it('keeps independently delivered variants expressible on shared commands', () => {
  const input = (id: string) => request('schema', 'cli.' + id).capability.inputSchema;
  expect(input('notes').properties.kind.enum).toEqual(expect.arrayContaining(['unit', 'body']));
  expect(input('speakers').properties.manuscriptId).toBeDefined();
  const actions = (id: string) => {
    const s = input(id);
    return new Set(
      (s.oneOf ?? s.anyOf).map(
        (v: { properties: { action: { const: string } } }) => v.properties.action.const,
      ),
    );
  };
  expect(actions('namingEdit')).toEqual(new Set(['create', 'update']));
  expect(actions('editUnitNotes')).toEqual(new Set(['add', 'update']));
  const asset = input('assetLanguages').properties.patch.anyOf;
  expect(asset).toEqual(
    expect.arrayContaining(
      ['languages', 'displayName', 'material'].map((key) =>
        expect.objectContaining({
          properties: expect.objectContaining({ [key]: expect.anything() }),
        }),
      ),
    ),
  );
});
