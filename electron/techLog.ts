import log from 'electron-log/node';
import { existsSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { isDesktopOperation } from '../src/db/desktop/operationContract';
import { setOperationSink } from '../src/db/desktop/operationTelemetry';
import { z } from 'zod';

const record = z.object({
  time: z.iso.datetime(),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  method: z
    .string()
    .refine(
      (m) =>
        ['startup', 'project.open', 'project.close', 'reopen'].includes(m) || isDesktopOperation(m),
    ),
  elapsedMs: z.int().nonnegative(),
  outcome: z.enum(['ok', 'failed', 'blocked']),
  category: z.enum(['sqlite', 'filesystem', 'other']).optional(),
  operationHash: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
});
const fileName = 'operations.jsonl';
export function startTechLog(dir: string, version: string, maxSize = 5 * 1024 * 1024) {
  const logger = log.create({ logId: 'desktop-operations' });
  logger.transports.console.level = false;
  const file = logger.transports.file;
  file.resolvePathFn = () => join(dir, fileName);
  file.format = '{text}';
  file.maxSize = maxSize;
  file.archiveLogFn = ({ path }) => {
    if (existsSync(path + '.1')) renameSync(path + '.1', path + '.2');
    renameSync(path, path + '.1');
  };
  const write: NonNullable<Parameters<typeof setOperationSink>[0]> = (event) => {
    const parsed = record.safeParse({ ...event, time: new Date().toISOString(), version });
    if (parsed.success) logger.info(JSON.stringify(parsed.data));
  };
  setOperationSink(write);
  write({ method: 'startup', elapsedMs: 0, outcome: 'ok' });
}

export function recentTechLog(dir: string) {
  const entries: z.infer<typeof record>[] = [];
  for (const suffix of ['', '.1', '.2']) {
    try {
      const lines = readFileSync(join(dir, fileName + suffix), 'utf8').split('\n');
      for (const line of lines.reverse()) {
        if (!line) continue;
        try {
          const result = record.safeParse(JSON.parse(line));
          if (result.success) entries.push(result.data);
          if (entries.length === 100) return entries;
        } catch {
          /* A partial final line is not a diagnostic record. */
        }
      }
    } catch {
      /* Optional local log may not exist. */
    }
  }
  return entries;
}
