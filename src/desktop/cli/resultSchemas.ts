import { z } from 'zod';
import { cliResults, type CliResultSpec } from '../../db/desktop/operationContract';
import { record } from './logRecords';

// Input is the parsed invocation without transport switches (--json and --).
// This same validator selects the result branch before any project access.
const project = z.string().regex(/\S/);
const count = z.int().nonnegative();
const schemaVersion = z.literal(1);
const report = z.strictObject({
  version: count,
  integrityErrors: count.nullable(),
  foreignKeyErrors: count.nullable(),
  orphanNoteCount: count.nullable(),
  ok: z.boolean(),
});
const diagnostic = z.strictObject({
  schemaVersion,
  command: z.literal('diagnose'),
  appVersion: z.string(),
  system: z.strictObject({ platform: z.string(), arch: z.string(), release: z.string() }),
  report,
  logs: z.array(record).max(100),
});

// Preserve the existing platform's basename semantics, including POSIX backslashes.
const extensions =
  process.platform !== 'win32'
    ? {
        json: /[^/]\.[jJ][sS][oO][nN]$/,
        jyt: /[^/]\.[jJ][yY][tT]$/,
        jym: /[^/]\.[jJ][yY][mM]$/,
      }
    : {
        json: /[^/\\]\.[jJ][sS][oO][nN]$/,
        jyt: /[^/\\]\.[jJ][yY][tT]$/,
        jym: /[^/\\]\.[jJ][yY][mM]$/,
      };
export function resultSchemas(spec: CliResultSpec) {
  const command = z.literal(spec.command);
  const extension =
    spec.branch === 'json' || spec.branch === 'jyt' || spec.branch === 'jym'
      ? spec.branch
      : undefined;
  const input = extension
    ? z.strictObject({ command, project, out: z.string().regex(extensions[extension]) })
    : z.strictObject({ command, project });
  function output() {
    switch (spec.command) {
      case 'inspect':
        return z.strictObject({
          schemaVersion,
          command,
          version: count,
          manuscripts: count,
          recordings: count,
        });
      case 'doctor':
        return z.strictObject({ schemaVersion, command, report });
      case 'diagnose':
        return diagnostic;
      case 'export':
        return z.strictObject({
          schemaVersion,
          command,
          format: z.literal(spec.branch),
          bytes: count,
        });
    }
  }
  return { input, output: output(), extension };
}

const validators = cliResults.map((spec) => ({ spec, input: resultSchemas(spec).input }));
export function invocationResult(input: unknown) {
  const matches = validators.filter((v) => v.input.safeParse(input).success);
  return matches.length === 1 ? matches[0]?.spec : undefined;
}
