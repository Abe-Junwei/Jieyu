/** Native fault harness only; never a production build entry or renderer API. */
import fs from 'node:fs';
import type { EventEmitter } from 'node:events';
import Database from 'better-sqlite3';
import { CreationFiles } from '../../src/desktop/skeleton/projectCreationFiles';
import { CreationHistory } from '../../src/desktop/skeleton/projectCreationHistory';
import type { CreationHistoryReview } from '../../src/desktop/skeleton/projectCreationHistory';
import { ProjectCreation } from '../../src/desktop/skeleton/projectCreation';
import type { CreationAuthority } from '../../src/desktop/skeleton/projectCreation';

const port = (
  process as unknown as { parentPort: EventEmitter & { postMessage: (data: unknown) => void } }
).parentPort;
port.once(
  'message',
  (event: {
    data: {
      input: unknown;
      authority: CreationAuthority;
      action: 'create' | 'inspect' | 'raw-probe' | 'compact-history' | 'clear-history';
      review?: CreationHistoryReview;
      stopAt?: string;
      source?: string;
      copy?: string;
    };
  }) => {
    const data = event.data;
    try {
      if (data.action === 'raw-probe') {
        fs.copyFileSync(data.source!, data.copy!, fs.constants.COPYFILE_EXCL);
        const db = new Database(data.copy!, { fileMustExist: true });
        try {
          port.postMessage({
            rows: db.prepare('SELECT COUNT(*) AS n FROM project').get(),
            check: db.prepare('PRAGMA quick_check').all(),
          });
        } finally {
          db.close();
        }
        return;
      }
      const checkpoint = (step: string) => {
        if (data.stopAt !== step) return;
        port.postMessage({ checkpoint: step });
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
      };
      const history = new CreationHistory(new CreationFiles(process.argv[2]!), checkpoint);
      if (data.action === 'compact-history') {
        port.postMessage({ count: history.compact(data.authority.generation) });
        return;
      }
      if (data.action === 'clear-history') {
        history.clear(data.review!, []);
        port.postMessage({ state: 'history-cleared' });
        return;
      }
      const engine = new ProjectCreation(process.argv[2]!, { checkpoint });
      port.postMessage(
        data.action === 'inspect'
          ? engine.inspect(data.input, data.authority)
          : engine.create(data.input, data.authority),
      );
    } catch (error) {
      port.postMessage({ error: error instanceof Error ? error.message : String(error) });
    }
  },
);
