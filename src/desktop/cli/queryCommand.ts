import { parseArgs } from 'node:util';
import { z } from 'zod';
import { formalPage, pageLimit, ReadDenied, StaleCursor } from '../../db/desktop/formalPage';
import { InvalidReadScope } from '../../db/desktop/formalRead';
import { InvalidLibrary, ProjectBusy } from '../../db/desktop/readOnlyProject';
import { type ReadQuery } from '../../db/desktop/operationContract';
import { desktopCliEn, desktopCliZh } from '../../i18n/dictionaries/desktopCli';
import type { CliEnvironment } from './commands';
import { cliLocale } from './locale';

const id = z.string().regex(/\S/);
const time = z.number().nullable();
const items = {
  manuscripts: z.strictObject({ id, title: z.strictObject({ und: z.string() }) }),
  layers: z.strictObject({ id, manuscriptId: id, name: z.record(z.string(), z.string()) }),
  units: z.strictObject({
    id,
    manuscriptId: id,
    layerId: id,
    startMs: time,
    endMs: time,
    text: z.string(),
    speakerId: id.nullable(),
  }),
  speakers: z.strictObject({ id, code: z.string(), name: z.string() }),
};
const cursor = z.string().regex(/^[1-9][0-9]{0,15}\.[a-f0-9]{64}$/);
function schemas({ command, domain }: ReadQuery) {
  const scope =
    domain === 'units'
      ? { manuscriptId: id, layerId: id }
      : domain === 'layers'
        ? { manuscriptId: id }
        : domain === 'speakers'
          ? { manuscriptId: id.optional() }
          : {};
  const input = z.strictObject({
    command: z.literal(command),
    project: id,
    projectId: id.optional(),
    ...scope,
    limit: z.int().min(1).max(pageLimit).optional(),
    cursor: cursor.optional(),
  });
  const output = z.strictObject({
    schemaVersion: z.literal(1),
    command: z.literal(command),
    source: z.strictObject({
      command: z.literal(command),
      projectId: id,
      order: z.literal('desktop'),
      ...scope,
    }),
    revision: z.string(),
    total: z.int().nonnegative(),
    totalExact: z.literal(true),
    truncated: z.boolean(),
    nextCursor: cursor.nullable(),
    items: z.array(items[domain]),
  });
  return { input, output };
}
export function querySummary(spec: ReadQuery, dict: typeof desktopCliEn) {
  return {
    ...spec,
    revision: 1,
    branch: 'formal',
    purpose: dict[('cli.purpose.' + spec.id) as keyof typeof dict],
    effect: 'read',
    availability: 'requiresProject',
    conditions: ['existingProject', 'supportedFormat', 'exclusiveAccess', 'currentScope'],
  };
}
export function queryDetail(spec: ReadQuery, dict: typeof desktopCliEn) {
  const { input, output } = schemas(spec);
  const { domain, command } = spec;
  const valid = {
    command,
    project: 'sample-project',
    ...(domain !== 'manuscripts' ? { manuscriptId: 'm' } : {}),
    ...(domain === 'units' ? { layerId: 'l' } : {}),
    limit: 50,
  };
  return {
    ...querySummary(spec, dict),
    scope: 'project',
    protocol: 'json',
    projectWrite: false,
    network: false,
    authorization: 'explicitProjectPath',
    undo: 'none',
    receipt: 'none',
    preview: null,
    options: {
      projectId: '--project-id',
      ...(valid.manuscriptId ? { manuscriptId: '--manuscript' } : {}),
      ...(valid.layerId ? { layerId: '--layer' } : {}),
      limit: '--limit',
      cursor: '--cursor',
    },
    pagination: {
      defaultLimit: 50,
      maxLimit: pageLimit,
      order: 'desktop',
      continueWith: '--cursor',
      restartOn: 'staleCursor',
    },
    exitCodes: { success: 0, failed: 1, usageOrStale: 2, busy: 3, invalid: 4, inconsistent: 5 },
    inputSchema: z.toJSONSchema(input, { target: 'draft-7' }),
    outputSchema: z.toJSONSchema(output, { target: 'draft-7' }),
    examples: {
      valid,
      invalid: { ...valid, limit: 0 },
      argv: [
        command,
        valid.project,
        ...(valid.manuscriptId ? ['--manuscript', valid.manuscriptId] : []),
        ...(valid.layerId ? ['--layer', valid.layerId] : []),
        '--limit',
        '50',
        '--json',
      ],
    },
  };
}
function parse(spec: ReadQuery, args: string[]) {
  const { positionals, values, tokens } = parseArgs({
    args,
    allowPositionals: true,
    tokens: true,
    options: {
      'project-id': { type: 'string' },
      manuscript: { type: 'string' },
      layer: { type: 'string' },
      limit: { type: 'string' },
      cursor: { type: 'string' },
      json: { type: 'boolean' },
    },
  });
  const options = tokens.filter((t) => t.kind === 'option').map((t) => t.name);
  if (
    positionals.length !== 2 ||
    new Set(options).size !== options.length ||
    (values.limit !== undefined && !/^[1-9]\d{0,2}$/.test(values.limit))
  )
    throw new InvalidReadScope();
  const [command, project] = positionals;
  const parsed = schemas(spec).input.parse({
    command,
    project,
    limit: Number(values.limit ?? 50),
    cursor: values.cursor,
    projectId: values['project-id'],
    ...(values.manuscript !== undefined ? { manuscriptId: values.manuscript } : {}),
    ...(values.layer !== undefined ? { layerId: values.layer } : {}),
  });
  return { ...parsed, manuscriptId: values.manuscript, layerId: values.layer };
}
export function queryCommand(spec: ReadQuery, argv: string[], env: CliEnvironment) {
  const json = argv
    .slice(0, argv.includes('--') ? argv.indexOf('--') : argv.length)
    .includes('--json');
  const dict =
    json || cliLocale(env.userData, env.systemLocale) === 'en-US' ? desktopCliEn : desktopCliZh;
  function failure(
    exitCode: number,
    error:
      | 'usage'
      | 'busy'
      | 'invalid'
      | 'staleCursor'
      | 'denied'
      | 'failed'
      | 'invalidScope'
      | 'invalidResult',
  ) {
    const recovery =
      error === 'staleCursor'
        ? 'restartQuery'
        : error === 'busy'
          ? 'closeProject'
          : 'jieyu schema ' + spec.id + ' --json';
    return {
      exitCode,
      stdout: json ? JSON.stringify({ schemaVersion: 1, error, recovery }) + '\n' : '',
      stderr: json
        ? ''
        : dict[('cli.' + (error === 'usage' ? 'queryUsage' : error)) as keyof typeof dict] + '\n',
    };
  }
  let input;
  try {
    input = parse(spec, argv);
  } catch {
    return failure(2, 'usage');
  }
  try {
    const { project, limit, cursor } = input;
    const page = formalPage(
      project,
      {
        command: spec.command,
        limit: limit ?? 50,
        cursor,
        manuscriptId: input.manuscriptId,
        layerId: input.layerId,
      },
      // Local CLI authority is the explicit path opened read-only by the OS.
      // An optional identity pins a follow-up query even before its first page.
      (projectId) =>
        input.projectId === undefined || input.projectId === projectId ? 'local-cli' : null,
    );
    const data = JSON.stringify(page);
    if (!schemas(spec).output.safeParse(JSON.parse(data)).success)
      return failure(5, 'invalidResult');
    return {
      exitCode: 0,
      stdout:
        (json ? data : querySummary(spec, dict).purpose + '\n' + JSON.stringify(page, null, 2)) +
        '\n',
      stderr: '',
    };
  } catch (error) {
    if (error instanceof ProjectBusy) return failure(3, 'busy');
    if (error instanceof InvalidLibrary) return failure(4, 'invalid');
    if (error instanceof StaleCursor) return failure(2, 'staleCursor');
    if (error instanceof InvalidReadScope) return failure(2, 'invalidScope');
    if (error instanceof ReadDenied) return failure(2, 'denied');
    return failure(1, 'failed');
  }
}
