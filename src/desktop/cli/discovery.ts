import { editWrites } from '../../db/desktop/standaloneEdits';
import { editDetail, editSummary } from './editCommand';
import { deviceDetail, deviceSummary } from './deviceCommand';
import { deviceQueries } from '../../db/desktop/operationContract';
import { catalogQuery } from '../../db/desktop/operationContract';
import { catalogSummary, catalogDetail } from './creationCommand';
import { querySummary, queryDetail } from './queryCommand';
import { speakerSummary, speakerDetail } from './speakerCommand';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import {
  readQueries,
  cliResults,
  resolveCliResult,
  type CliResultSpec,
} from '../../db/desktop/operationContract';
import { desktopCliEn, desktopCliZh } from '../../i18n/dictionaries/desktopCli';
import { cliLocale } from './locale';
import type { CliEnvironment } from './commands';
import { resultSchemas } from './resultSchemas';

type Dictionary = typeof desktopCliEn;
function summary(spec: CliResultSpec, dict: Dictionary) {
  const { id, domain, command, branch } = spec;
  const writesFile = command === 'export' || branch === 'json';
  return {
    id,
    domain,
    command,
    branch,
    revision: 1,
    purpose: dict[`cli.purpose.${id}`],
    effect: writesFile ? 'createFile' : 'read',
    entry: 'cli',
    availability: 'requiresProject',
    conditions: [
      'existingProject',
      'supportedFormat',
      'exclusiveAccess',
      ...(writesFile ? ['newFileOutsideProject'] : []),
    ],
  };
}

function detail(spec: CliResultSpec, dict: Dictionary) {
  const { input, output, extension } = resultSchemas(spec);
  const example = {
    command: spec.command,
    project: 'sample-project',
    ...(extension ? { out: 'sample.' + extension } : {}),
  };
  const invalid = extension
    ? { command: spec.command, project: example.project }
    : { ...example, out: 'unexpected.json' };
  return {
    ...summary(spec, dict),
    scope: 'project',
    protocol: 'json',
    exitCodes: { success: 0, failed: 1, usageOrOutput: 2, busy: 3, invalid: 4, inconsistent: 5 },
    projectWrite: false,
    network: false,
    authorization: extension ? 'explicitOutputPath' : 'explicitProjectPath',
    undo: 'none',
    receipt: 'none',
    preview: spec.branch === 'json' ? 'cli.diagnosePreview' : null,
    inputSchema: z.toJSONSchema(input, { target: 'draft-7' }),
    outputSchema: z.toJSONSchema(output, { target: 'draft-7' }),
    examples: {
      valid: example,
      invalid,
      argv: [
        spec.command,
        example.project,
        ...(example.out ? ['--out', example.out] : []),
        '--json',
      ],
    },
  };
}

function query(argv: string[], dict: Dictionary) {
  const { positionals, values, tokens } = parseArgs({
    args: argv,
    allowPositionals: true,
    tokens: true,
    options: { domain: { type: 'string' }, json: { type: 'boolean' } },
  });
  const options = tokens.filter((t) => t.kind === 'option').map((t) => t.name);
  if (new Set(options).size !== options.length) return 'usage';
  const [command, id] = positionals;
  if (command === 'capabilities' && positionals.length === 1) {
    const results = [
      ...editWrites.map((q) => editSummary(q, dict)),
      ...deviceQueries.map((q) => deviceSummary(q, dict)),
      catalogSummary(dict),
      ...readQueries.map((q) => querySummary(q, dict)),
      ...cliResults.map((s) => summary(s, dict)),
      speakerSummary(dict['cli.purpose.cli.speakerCreate']),
      speakerSummary(dict['cli.purpose.cli.participantCreate'], true),
    ]
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .filter((spec) => values.domain === undefined || spec.domain === values.domain);
    if (!results.length) return 'unknownDomain';
    return {
      schemaVersion: 1,
      command,
      capabilities: results,
    } as const;
  }
  if (
    command === 'schema' &&
    positionals.length === 2 &&
    id?.trim() &&
    values.domain === undefined
  ) {
    const edit = editWrites.find((q) => q.id === id);
    if (edit) return { schemaVersion: 1, command, capability: editDetail(edit, dict) } as const;
    const device = deviceQueries.find((q) => q.id === id);
    if (device)
      return { schemaVersion: 1, command, capability: deviceDetail(device, dict) } as const;
    if (id === catalogQuery.id)
      return { schemaVersion: 1, command, capability: catalogDetail(dict) } as const;
    const read = readQueries.find((q) => q.id === id);
    if (read) return { schemaVersion: 1, command, capability: queryDetail(read, dict) } as const;
    if (id === 'cli.participantCreate')
      return {
        schemaVersion: 1,
        command,
        capability: speakerDetail(dict['cli.purpose.cli.participantCreate'], true),
      } as const;
    if (id === 'cli.speakerCreate')
      return {
        schemaVersion: 1,
        command,
        capability: speakerDetail(dict['cli.purpose.cli.speakerCreate']),
      } as const;
    const spec = resolveCliResult('cli', id);
    if (!spec) return 'unknownCapability';
    return { schemaVersion: 1, command, capability: detail(spec, dict) } as const;
  }
  return 'usage';
}

export function discover(argv: string[], env: CliEnvironment) {
  const json = argv
    .slice(0, argv.includes('--') ? argv.indexOf('--') : argv.length)
    .includes('--json');
  // Machine output is locale-independent and never needs a profile.
  const dict =
    json || cliLocale(env.userData, env.systemLocale) === 'en-US' ? desktopCliEn : desktopCliZh;
  let result: ReturnType<typeof query> | 'failed';
  try {
    result = query(argv, dict);
  } catch (error) {
    result =
      error instanceof TypeError &&
      'code' in error &&
      String(error.code).startsWith('ERR_PARSE_ARGS_')
        ? 'usage'
        : 'failed';
  }
  if (typeof result === 'string') {
    const text = json
      ? JSON.stringify({
          schemaVersion: 1,
          error: result,
          retryable: false,
          recovery: result === 'failed' ? 'checkInstallation' : 'jieyu capabilities --json',
        })
      : result === 'failed'
        ? dict['cli.failed']
        : dict[`cli.discovery.${result}`];
    return {
      exitCode: result === 'failed' ? 1 : 2,
      stdout: json ? text + '\n' : '',
      stderr: json ? '' : text + '\n',
    };
  }
  const text = json
    ? JSON.stringify(result)
    : result.command === 'capabilities'
      ? [
          dict['cli.discovery.list'],
          ...result.capabilities.map((s) => s.id + '  ' + s.purpose),
          dict['cli.discovery.detail'],
        ].join('\n')
      : result.capability.id +
        '  ' +
        result.capability.purpose +
        '\n' +
        JSON.stringify(result.capability, null, 2);
  return { exitCode: 0, stdout: text + '\n', stderr: '' };
}
