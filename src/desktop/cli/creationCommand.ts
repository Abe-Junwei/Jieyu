import { parseArgs } from 'node:util';
import { z } from 'zod';
import { catalogQuery as spec } from '../../db/desktop/operationContract';
import { CreationCatalog } from '../creationCatalog';
import type { CliEnvironment } from './commands';
import { desktopCliEn, desktopCliZh } from '../../i18n/dictionaries/desktopCli';
import { cliLocale } from './locale';

const input = z.strictObject({
  command: z.literal(spec.command),
  query: z.string().max(128).optional(),
  locale: z.enum(['en-US', 'zh-CN', 'fr-FR', 'de-DE', 'es-ES']).optional(),
  offset: z.int().nonnegative().optional(),
});
const output = z.strictObject({
  schemaVersion: z.literal(1),
  command: z.literal(spec.command),
  locale: input.shape.locale.unwrap(),
  total: z.int().nonnegative(),
  nextOffset: z.int().nonnegative().nullable(),
  items: z
    .array(
      z.strictObject({
        id: z.string(),
        label: z.string(),
        english: z.string(),
        iso6393: z.string().regex(/^[a-z]{3}$/),
        orthographies: z.array(z.strictObject({ id: z.string(), label: z.string() })),
      }),
    )
    .max(40),
});
export function catalogSummary(dict: typeof desktopCliEn) {
  return {
    ...spec,
    revision: 1,
    branch: 'catalog',
    purpose: dict['cli.purpose.cli.creationCatalog'],
    effect: 'read',
    availability: 'installed',
    conditions: ['installedCatalog'],
  };
}
export function catalogDetail(dict: typeof desktopCliEn) {
  const valid = { command: spec.command, query: 'eng', locale: 'en-US' };
  return {
    ...catalogSummary(dict),
    protocol: 'json',
    authorization: 'installedCatalog',
    projectWrite: false,
    network: false,
    undo: 'none',
    receipt: 'none',
    preview: null,
    options: { query: '--query', locale: '--locale', offset: '--offset' },
    pagination: {
      pageSize: 40,
      continueWith: '--offset',
      next: 'nextOffset',
      repeat: ['query', 'locale'],
    },
    exitCodes: { success: 0, failed: 1, usage: 2 },
    inputSchema: z.toJSONSchema(input, { target: 'draft-7' }),
    outputSchema: z.toJSONSchema(output, { target: 'draft-7' }),
    examples: {
      valid,
      invalid: { ...valid, offset: -1 },
      argv: [spec.command, '--query', 'eng', '--locale', 'en-US', '--json'],
    },
  };
}
export async function catalogCommand(argv: string[], env: CliEnvironment) {
  const json = argv
    .slice(0, argv.includes('--') ? argv.indexOf('--') : argv.length)
    .includes('--json');
  const dict =
    json || cliLocale(env.userData, env.systemLocale) === 'en-US' ? desktopCliEn : desktopCliZh;
  let exitCode = 2;
  try {
    const { values, positionals, tokens } = parseArgs({
      args: argv.slice(1),
      tokens: true,
      options: {
        json: { type: 'boolean' },
        locale: { type: 'string' },
        query: { type: 'string' },
        offset: { type: 'string' },
      },
    });
    const names = tokens.filter((t) => t.kind === 'option').map((t) => t.name);
    if (
      positionals.length ||
      names.length !== new Set(names).size ||
      (values.offset !== undefined && !/^(0|[1-9]\d*)$/.test(values.offset))
    )
      throw Error();
    const {
      query = '',
      locale = 'en-US',
      offset = 0,
    } = input.parse({
      command: argv[0],
      query: values.query,
      locale: values.locale,
      offset: values.offset === undefined ? undefined : Number(values.offset),
    });
    exitCode = 1;
    if (!env.catalogRoot) throw Error();
    const page = await new CreationCatalog(env.catalogRoot).search({ query, locale, offset });
    const result = output.parse({
      schemaVersion: 1,
      command: spec.command,
      locale,
      total: page.total,
      nextOffset: page.next,
      items: page.entries.map(({ draftId: id, label, english, iso6393, orthographies }) => ({
        id,
        label,
        english,
        iso6393,
        orthographies: orthographies.map((o) => ({ id: o.draftId, label: o.label })),
      })),
    });
    return { exitCode: 0, stdout: JSON.stringify(result, null, json ? 0 : 2) + '\n', stderr: '' };
  } catch {
    const error = exitCode === 2 ? 'usage' : 'failed';
    return {
      exitCode,
      stdout: json
        ? JSON.stringify({
            schemaVersion: 1,
            error,
            recovery: 'jieyu schema ' + spec.id + ' --json',
          }) + '\n'
        : '',
      stderr: json ? '' : dict[exitCode === 2 ? 'cli.queryUsage' : 'cli.failed'] + '\n',
    };
  }
}
