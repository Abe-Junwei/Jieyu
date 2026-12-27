import { InvalidLibrary, ProjectBusy } from '../../db/desktop/readOnlyProject';
import { argumentsFor, executeCli, OutputError, UsageError, type CliEnvironment } from './commands';
import { cliLocale } from './locale';
import { renderCli } from './output';

export function runCli(argv: string[], env: CliEnvironment) {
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
    const kind =
      error instanceof UsageError
        ? 'usage'
        : error instanceof OutputError
          ? 'output'
          : error instanceof ProjectBusy
            ? 'busy'
            : error instanceof InvalidLibrary
              ? 'invalid'
              : 'failed';
    const exitCode = { usage: 2, output: 2, busy: 3, invalid: 4, failed: 1 }[kind];
    const json = argv
      .slice(0, argv.includes('--') ? argv.indexOf('--') : argv.length)
      .includes('--json');
    const text = renderCli({ schemaVersion: 1, error: kind }, locale, json, false) + '\n';
    return { exitCode, stdout: json ? text : '', stderr: json ? '' : text };
  }
}
