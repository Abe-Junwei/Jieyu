import { editWrites } from '../../db/desktop/standaloneEdits';
import { deviceCommand } from './deviceCommand';
import { catalogCommand } from './creationCommand';
import { deviceQueries, catalogQuery, readQueries } from '../../db/desktop/operationContract';
import { queryCommand } from './queryCommand';
import { participantCommand, speakerCommand } from './speakerCommand';
import { InvalidLibrary, ProjectBusy } from '../../db/desktop/readOnlyProject';
import { DesktopPackageTooLarge } from '../../db/desktop/projectExchange';
import {
  argumentsFor,
  executeCli,
  InconsistentProject,
  OutputError,
  UsageError,
  type CliEnvironment,
} from './commands';
import { discover } from './discovery';
import { cliLocale } from './locale';
import { renderCli } from './output';

export async function runDesktopCli(argv: string[], env: CliEnvironment) {
  if (argv[0] === catalogQuery.command) return catalogCommand(argv, env);
  const device = deviceQueries.find((q) => q.command === argv[0]);
  if (device) return deviceCommand(device, argv, env);
  return runCli(argv, env);
}
export function runCli(argv: string[], env: CliEnvironment) {
  const query = readQueries.find((q) => q.command === argv[0]);
  if (query) return queryCommand(query, argv, env);
  const edit = editWrites.find((s) => s.command === argv[0]);
  if (edit || argv[0] === 'speakers.create' || argv[0] === participantCommand)
    return speakerCommand(argv, env.userData, edit);
  if (argv[0] === 'capabilities' || argv[0] === 'schema') return discover(argv, env);
  const locale = cliLocale(env.userData, env.systemLocale);
  try {
    const input = argumentsFor(argv);
    const result = executeCli(input, env);
    const exitCode = 'report' in result && !result.report.ok ? 5 : 0;
    return {
      exitCode,
      stdout: renderCli(result, locale, input.json, input.out !== undefined) + '\n',
      stderr: '',
    };
  } catch (error) {
    const kind = classify(error);
    const exitCode = {
      usage: 2,
      output: 2,
      tooLarge: 2,
      busy: 3,
      invalid: 4,
      inconsistent: 5,
      failed: 1,
    }[kind];
    const json = argv
      .slice(0, argv.includes('--') ? argv.indexOf('--') : argv.length)
      .includes('--json');
    const text = renderCli({ schemaVersion: 1, error: kind }, locale, json, false) + '\n';
    return { exitCode, stdout: json ? text : '', stderr: json ? '' : text };
  }
}

function classify(error: unknown) {
  if (error instanceof UsageError) return 'usage';
  if (error instanceof OutputError) return 'output';
  if (error instanceof DesktopPackageTooLarge) return 'tooLarge';
  if (error instanceof ProjectBusy) return 'busy';
  if (error instanceof InvalidLibrary) return 'invalid';
  if (error instanceof InconsistentProject) return 'inconsistent';
  return 'failed';
}
