import { record, fileName } from '../src/desktop/cli/logRecords';
export { recentTechLog } from '../src/desktop/cli/logRecords';
import log from 'electron-log/node';
import { existsSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { setOperationSink } from '../src/db/desktop/operationTelemetry';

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
