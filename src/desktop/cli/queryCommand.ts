import { conversionSummary } from './conversionCommand';
import { segmentCounts } from './segmentSchema';
import { queryLabel } from './queryText';
import { flags, filteredSchemas, samples, type QueryProtocol } from './queryFilters';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { formalPage, pageLimit, ReadDenied, StaleCursor } from '../../db/desktop/formalPage';
import { InvalidReadScope } from '../../db/desktop/formalRead';
import { InvalidLibrary, ProjectBusy } from '../../db/desktop/readOnlyProject';
import { type ReadQuery } from '../../db/desktop/operationContract';
import { desktopCliEn, desktopCliZh } from '../../i18n/dictionaries/desktopCli';
import type { CliEnvironment } from './commands';
import { detailItems } from './detailSchemas';
import { cliLocale } from './locale';

const id = z.string().regex(/\S/);
const time = z.number().nullable();
const items = {
  manuscripts: z.strictObject({ id, title: z.strictObject({ und: queryLabel }) }),
  layers: z.strictObject({ id, manuscriptId: id, name: z.record(z.string(), queryLabel) }),
  units: z.strictObject({
    id,
    manuscriptId: id,
    layerId: id,
    startMs: time,
    endMs: time,
    text: queryLabel,
    speakerId: id.nullable(),
  }),
  speakers: z.strictObject({ id, code: queryLabel, name: queryLabel }),
};
const cursor = z.string().regex(/^[1-9][0-9]{0,15}\.[a-f0-9]{64}$/);
function schemas(spec: ReadQuery) {
  const { command, domain } = spec;
  const detail = 'detail' in spec;
  const filter = 'filtered' in spec ? filteredSchemas[spec.command] : undefined;
  const scope =
    'filtered' in spec
      ? {}
      : domain === 'units'
        ? { manuscriptId: id, layerId: id, ...(detail ? { unitId: id } : {}) }
        : domain === 'layers'
          ? detail
            ? { manuscriptId: id, layerId: id }
            : { manuscriptId: id }
          : domain === 'speakers'
            ? { manuscriptId: id.optional() }
            : domain === 'manuscripts' && detail
              ? { manuscriptId: id }
              : {};
  const input = z.strictObject({
    command: z.literal(command),
    project: id,
    projectId: id.optional(),
    ...(filter ? filter.input.shape : scope),
    ...(detail
      ? {}
      : { limit: z.int().min(1).max(pageLimit).optional(), cursor: cursor.optional() }),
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
    total: detail ? z.literal(1) : z.int().nonnegative(),
    ...(command === 'workspace.filterSegments' ? segmentCounts : {}),
    ...(command === 'layers.previewConversion' ? { conversion: conversionSummary } : {}),
    totalExact: z.literal(true),
    truncated: detail ? z.literal(false) : z.boolean(),
    nextCursor: detail ? z.null() : cursor.nullable(),
    items:
      'filtered' in spec
        ? detail
          ? z.array(filteredSchemas[spec.command].item).length(1)
          : z.array(filteredSchemas[spec.command].item)
        : 'detail' in spec
          ? z.array(detailItems[spec.command]).length(1)
          : z.array(items[spec.domain]),
  });
  if (spec.command === 'naming.previewManuscript') {
    return {
      input: input
        .refine((value) => 'assetId' in value || 'name' in value)
        .meta({ anyOf: [{ required: ['assetId'] }, { required: ['name'] }] }),
      output,
    };
  }
  return { input, output };
}
export function querySummary(spec: ReadQuery, dict: typeof desktopCliEn) {
  return {
    ...spec,
    revision: 1,
    branch: 'detail' in spec ? 'detail' : 'formal',
    purpose: dict[('cli.purpose.' + spec.id) as keyof typeof dict],
    effect: 'read',
    availability: 'requiresProject',
    conditions: ['existingProject', 'supportedFormat', 'exclusiveAccess', 'currentScope'],
  };
}
export function queryDetail(
  spec: ReadQuery,
  dict: typeof desktopCliEn,
): ReturnType<typeof querySummary> & QueryProtocol {
  const { input, output } = schemas(spec);
  const { domain, command } = spec;
  const detail = 'detail' in spec;
  const examples: Record<string, string> =
    'filtered' in spec
      ? samples[spec.command]
      : {
          ...(domain !== 'project' && (detail || domain !== 'manuscripts')
            ? { manuscriptId: 'm' }
            : {}),
          ...(domain === 'units' || (detail && domain === 'layers') ? { layerId: 'l' } : {}),
          ...(detail && domain === 'units' ? { unitId: 'u' } : {}),
        };
  const options = Object.fromEntries(
    Object.entries(flags(spec))
      .filter(([key]) => 'filtered' in spec || key in examples)
      .map(([key, flag]) => [key, '--' + flag]),
  );
  const valid = {
    command,
    project: 'sample-project',
    ...examples,
    ...(detail ? {} : { limit: 50 }),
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
      ...options,
      ...(detail ? {} : { limit: '--limit', cursor: '--cursor' }),
    },
    pagination: detail
      ? null
      : {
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
        ...Object.entries(examples).flatMap(([key, value]) => [options[key]!, value]),
        ...(detail ? [] : ['--limit', '50']),
        '--json',
      ],
    },
  };
}
function parse(spec: ReadQuery, args: string[]) {
  const selectors = flags(spec);
  const stringOptions = Object.fromEntries(
    ['project-id', 'limit', 'cursor', ...Object.values(selectors)].map((name) => [
      name,
      { type: 'string' as const },
    ]),
  );
  const { positionals, values, tokens } = parseArgs({
    args,
    allowPositionals: true,
    tokens: true,
    options: { ...stringOptions, json: { type: 'boolean' } },
  });
  const strings = values as Record<string, string | undefined>;
  const options = tokens.filter((t) => t.kind === 'option').map((t) => t.name);
  if (
    positionals.length !== 2 ||
    new Set(options).size !== options.length ||
    (strings.limit !== undefined && !/^[1-9]\d{0,2}$/.test(strings.limit))
  )
    throw new InvalidReadScope();
  const [command, project] = positionals;
  const fields: Record<string, string> = {};
  for (const [key, flag] of Object.entries(selectors)) {
    const value = strings[flag];
    if (value !== undefined) fields[key] = value;
  }
  const parsed = schemas(spec).input.parse({
    command,
    project,
    ...(strings.limit !== undefined ? { limit: Number(strings.limit) } : {}),
    ...(strings.cursor !== undefined ? { cursor: strings.cursor } : {}),
    ...fields,
    projectId: strings['project-id'],
  });
  return {
    project: parsed.project,
    projectId: parsed.projectId,
    filters: 'filtered' in spec ? fields : undefined,
    manuscriptId: 'filtered' in spec ? undefined : fields.manuscriptId,
    layerId: 'filtered' in spec ? undefined : fields.layerId,
    unitId: 'filtered' in spec ? undefined : fields.unitId,
    limit: Number(strings.limit ?? ('detail' in spec ? 1 : 50)),
    cursor: strings.cursor,
  };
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
        limit,
        cursor,
        manuscriptId: input.manuscriptId,
        layerId: input.layerId,
        unitId: input.unitId,
        filters: input.filters,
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
