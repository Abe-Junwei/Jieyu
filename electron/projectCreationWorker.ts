import { executeProjectCreation } from '../src/desktop/skeleton/projectCreationCommands';
import type { CreationAuthority, CreationAction } from '../src/desktop/projectCreationTypes';

const port = process.parentPort;
if (!port) throw new Error('creation worker requires utility process');
port.once(
  'message',
  (event: { data: { action: CreationAction; input: unknown; authority?: CreationAuthority } }) => {
    port.postMessage(executeProjectCreation(process.argv[2], event.data));
    process.exitCode = 0;
  },
);
