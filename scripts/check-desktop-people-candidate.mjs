// Run from the repository root. The isolation suite cannot authorize a production switch.
import { execFileSync } from 'node:child_process';
import { accessSync } from 'node:fs';
import { differences, inventory } from './check-desktop-people-fields.mjs';

import { loadCutoverSources, cutoverRoutes } from './lib/desktop-people-cutover.mjs';

const args = process.argv.slice(2);
if (args.length && (args.length !== 1 || !['--check-exit', '--inventory'].includes(args[0])))
  throw Error('Usage: node scripts/check-desktop-people-candidate.mjs [--check-exit|--inventory]');

const counts = inventory();
const legacy = differences(51, counts);
const matches = Object.values(counts).reduce((sum, value) => sum + value.count, 0);
const summary = `[people-51] legacy fields ${legacy.length ? 'HOLD' : 'clear'} (${legacy.length} files, ${matches} matches)`;
if (args[0] === '--inventory') {
  console.log(
    JSON.stringify({ fields: counts, routes: cutoverRoutes(loadCutoverSources()) }, null, 2),
  );
} else if (args.length) {
  console.log(summary);
  if (legacy.length) {
    console.error(legacy.join('\n'));
    process.exitCode = 1;
  }
} else {
  const routes = cutoverRoutes(loadCutoverSources());
  console.log(
    `[people-51] ${new Set(routes.map((r) => r.method)).size} methods, ${routes.length} registered scenarios`,
  );
  // Exact paths prevent a removed test file from silently shrinking this matrix.
  const probes = [
    'compat',
    'format',
    'relations',
    'round2',
    'round2-history',
    'round3',
    'round3-exchange',
    'session',
    'interlocutors',
    'p4',
    'p4-exchange',
    'p5',
    'p6',
    'cutover',
    'production',
    'import-undo',
  ];
  const desktop = [
    'formatFreeze',
    'schema',
    'projectIntegrity',
    'openProject',
    'operationContract',
    'speakerAssign',
    'speakerDirectory',
    'unitRecipients',
    'annotationParticipants',
    'manuscriptDirectText',
    'speakerFields',
    'speakerInheritance',
    'speakerReceipts',
    'participantProofImport',
    'participantProofRecovery',
    'editReceipts',
    'customFieldReferences',
    'recordingTarget',
    'layerLaneLocks',
    'foreignImport',
    'unitViewScope',
    'unitSplit',
    'unitMerge',
    'sessionHistory',
    'historyJump',
    'historyCoverage',
    'projectExchange',
    'projectExchangePayload',
    'projectMetadata',
    'dailyBackup',
    'projectAssetPurge',
    'sourceAlignmentBackup',
  ];
  const files = [
    ...probes.map((name) => `tests/project-people/project-people-${name}.probe.test.ts`),
    ...desktop.map((name) => `src/db/desktop/${name}.test.ts`),
    'scripts/check-desktop-people-fields.test.ts',
    'src/pages/desktopTranscriptionViewHost.test.ts',
    'src/pages/useDesktopTranscriptionSpeakerController.test.tsx',
  ];
  for (const file of files) accessSync(file);
  execFileSync(process.execPath, ['scripts/check-desktop-people-fields.mjs'], { stdio: 'inherit' });
  execFileSync(
    process.execPath,
    ['node_modules/vitest/vitest.mjs', 'run', '--no-cache', '--maxWorkers=3', ...files],
    { stdio: 'inherit' },
  );
  console.log(
    '[people-51] candidate 51 production and isolation checks passed. Release approval is separate.',
  );
  console.log(summary);
}
