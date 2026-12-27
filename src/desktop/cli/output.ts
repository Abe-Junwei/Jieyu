import { desktopCliEn, desktopCliZh } from '../../i18n/dictionaries/desktopCli';
import type { Locale } from '../../i18n';
import type { executeCli } from './commands';

type Result =
  | ReturnType<typeof executeCli>
  | {
      schemaVersion: 1;
      error: 'usage' | 'busy' | 'invalid' | 'output' | 'failed' | 'tooLarge' | 'inconsistent';
    };
export function renderCli(result: Result, locale: Locale, json: boolean, saved: boolean) {
  if (json) return JSON.stringify(result);
  const dict = locale === 'en-US' ? desktopCliEn : desktopCliZh;
  if ('error' in result) return dict[`cli.${result.error}`];
  if (result.command === 'export') return dict['cli.saved'];
  if (result.command === 'diagnose')
    return (
      (saved ? dict['cli.saved'] : dict['cli.preview']) + '\n' + JSON.stringify(result, null, 2)
    );
  const values: Record<string, unknown> = result.command === 'inspect' ? result : result.report;
  return dict[`cli.${result.command}`].replace(/\{(\w+)\}/g, (_, key: string) =>
    String(values[key] ?? dict['cli.unavailable']),
  );
}
