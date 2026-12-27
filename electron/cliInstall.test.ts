import { expect, it } from 'vitest';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  writeFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { commandLink } from './cliInstall';

it('reopens command ownership and refuses alternate targets or existing user files', () => {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-command-'));
  try {
    const command = commandLink(root, root);
    const target = join(root, 'jieyu');
    writeFileSync(target, 'wrapper');
    command.install();
    expect(readlinkSync(command.file)).toBe(target);
    const other = commandLink(root, join(root, 'other'));
    expect(() => other.uninstall()).toThrow();
    expect(() => other.install()).toThrow();
    expect(readFileSync(command.file, 'utf8')).toBe('wrapper');
    commandLink(root, root).uninstall();
    expect(existsSync(command.file)).toBe(false);
    writeFileSync(command.file, 'user');
    expect(() => command.install()).toThrow();
    expect(() => command.uninstall()).toThrow();
    expect(readFileSync(command.file, 'utf8')).toBe('user');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
