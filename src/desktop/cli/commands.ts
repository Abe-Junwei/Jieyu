import {
  openSync,
  closeSync,
  linkSync,
  realpathSync,
  statSync,
  writeFileSync,
  unlinkSync,
} from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { release } from 'node:os';
import { parseArgs } from 'node:util';
import { withReadOnlyProject } from '../../db/desktop/readOnlyProject';
import { projectDoctor } from '../../db/desktop/projectDoctor';
import { readProjectOverview } from '../../db/desktop/projectOverview';
import { DESKTOP_PROJECT_USER_VERSION } from '../../db/desktop/schema';
import {
  assertExportTarget,
  assertImportableExchange,
  exportDesktopJyt,
  exportDesktopJym,
} from '../../db/desktop/projectExchange';
import { recentTechLog } from './logRecords';

export type CliEnvironment = {
  version: string;
  logs: string;
  userData: string;
  systemLocale: string;
};
export class UsageError extends Error {}
export class OutputError extends Error {}
export class InconsistentProject extends Error {}

export function argumentsFor(argv: string[]) {
  try {
    const { positionals, values, tokens } = parseArgs({
      args: argv,
      allowPositionals: true,
      tokens: true,
      options: { out: { type: 'string' }, json: { type: 'boolean' } },
    });
    const [command, path] = positionals;
    const options = tokens.filter((t) => t.kind === 'option').map((t) => t.name);
    if (
      new Set(options).size !== options.length ||
      positionals.length !== 2 ||
      !path?.trim() ||
      !['inspect', 'doctor', 'diagnose', 'export'].includes(command ?? '')
    )
      throw new UsageError();
    const out = values.out;
    if (command === 'export' && !out) throw new UsageError();
    if (out !== undefined) {
      const ext = extname(out).toLowerCase();
      if (
        command === 'diagnose'
          ? ext !== '.json'
          : command !== 'export' || !['.jyt', '.jym'].includes(ext)
      )
        throw new UsageError();
    }
    return { command, path, out, json: values.json === true };
  } catch {
    throw new UsageError();
  }
}

// Publish a complete file without ever replacing an existing name (including symlinks).
function publish(folder: string, out: string, bytes: Uint8Array | string) {
  try {
    const parent = realpathSync(dirname(out));
    // realpath can preserve case and Unicode aliases on case-insensitive volumes.
    const project = statSync(folder, { bigint: true });
    for (let dir = parent; ; dir = dirname(dir)) {
      const ancestor = statSync(dir, { bigint: true });
      if (ancestor.dev === project.dev && ancestor.ino === project.ino) throw new OutputError();
      if (dirname(dir) === dir) break;
    }
    const target = join(parent, basename(out));
    assertExportTarget(folder, target);
    const temp = join(parent, '.jieyu-' + randomUUID() + '.tmp');
    const fd = openSync(temp, 'wx', 0o600);
    try {
      try {
        writeFileSync(fd, bytes);
      } finally {
        closeSync(fd);
      }
      linkSync(temp, target);
    } finally {
      try {
        unlinkSync(temp);
      } catch {
        /* No partial target was published. */
      }
    }
  } catch {
    throw new OutputError();
  }
}

export function executeCli(input: ReturnType<typeof argumentsFor>, env: CliEnvironment) {
  const { command, path, out } = input;
  // Publish only after the final lease check and successful close.
  let publishResult: (() => void) | undefined;
  const result = withReadOnlyProject(path, (db, folder) => {
    if (command === 'inspect') {
      const overview = readProjectOverview(db, folder);
      return {
        schemaVersion: 1,
        command: 'inspect',
        version: DESKTOP_PROJECT_USER_VERSION,
        manuscripts: overview.manuscripts.length,
        recordings: overview.recordings.count,
      } as const;
    }
    const report = projectDoctor(db);
    if (command === 'export' && out) {
      if (!report.ok) throw new InconsistentProject();
      const format = extname(out).toLowerCase() === '.jyt' ? 'jyt' : 'jym';
      const bytes = format === 'jyt' ? exportDesktopJyt(db) : exportDesktopJym(db, folder);
      try {
        assertImportableExchange(bytes, format);
      } catch (cause) {
        throw new InconsistentProject('invalid exchange', { cause });
      }
      publishResult = () => publish(folder, out, bytes);
      return { schemaVersion: 1, command: 'export', format, bytes: bytes.byteLength } as const;
    }
    if (command === 'doctor') return { schemaVersion: 1, command: 'doctor', report } as const;
    const bundle = {
      schemaVersion: 1,
      command: 'diagnose',
      appVersion: env.version,
      system: { platform: process.platform, arch: process.arch, release: release() },
      report,
      logs: recentTechLog(env.logs),
    } as const;
    if (out) publishResult = () => publish(folder, out, JSON.stringify(bundle, null, 2) + '\n');
    return bundle;
  });
  publishResult?.();
  return result;
}
