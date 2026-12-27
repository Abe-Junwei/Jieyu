// Exact counts for operations outside project undo. New calls still require review.
import { historyTestProtection } from './desktop-history-inventory.mjs';
const logs = {
  'electron/main.ts#<module>|domain-call:startTechLog': 1,
  'electron/techLog.ts#record.method|domain-call:isDesktopOperation': 1,
  'electron/techLog.ts#startTechLog|file:renameSync': 2,
  'electron/techLog.ts#startTechLog|domain-call:setOperationSink': 1,
  'src/db/desktop/operationTelemetry.ts#observeOperation|domain-call:isDesktopOperation': 1,
  'src/db/desktop/operationTelemetry.ts#observeOperation|commit:run': 1,
  'src/db/desktop/operationTelemetry.ts#observeOperation.value|commit:run': 1,
  'src/db/desktop/projectSession.ts#observedOpenDesktopSession|domain-call:observeOperation': 1,
  'src/db/desktop/projectSession.ts#observedOpenDesktopSession|boundary:openDesktopSession': 1,
  'src/db/desktop/projectSession.ts#openDesktopSession|domain-call:observeOperation': 1,
  'src/db/desktop/projectSession.ts#observedOpenPreparedDesktopSession|domain-call:observeOperation': 1,
  'src/db/desktop/projectSession.ts#observedOpenPreparedDesktopSession|boundary:openPreparedDesktopSession': 1,
  'src/db/desktop/projectSession.ts#openPreparedDesktopSession|domain-call:observeOperation': 1,
  'src/db/desktop/projectSession.ts#abandonDesktopSession|domain-call:observeOperation': 1,
  'src/db/desktop/projectSession.ts#closeDesktopSession|domain-call:observeOperation': 1,
  'src/db/desktop/desktopCall.ts#observedCallDesktopSession|domain-call:observeOperation': 1,
  'src/db/desktop/desktopCall.ts#observedCallDesktopSession|boundary:callDesktopSession': 1,
  'src/db/desktop/desktopCall.ts#observedCallDesktopSessionWithVerifiedFiles|domain-call:observeOperation': 1,
};
const groups = [
  {
    test: 'src/db/desktop/readOnlyProject.test.ts',
    required: [
      'expect(hash(dir)).toBe(before)',
      'expect(readFileSync(journal)).toEqual(bytes)',
      'expect(() => withReadOnlyProject(dir, () => 0)).toThrow(ProjectBusy)',
      'expect(readdirSync(dir)).toEqual([])',
    ],
    points: {
      'src/db/desktop/readOnlyProject.ts#connect|domain-call:assertDatabaseInsideFolder': 1,
      'src/db/desktop/readOnlyProject.ts#connect|domain-call:projectLibraryHeaderMatches': 1,
      'src/db/desktop/readOnlyProject.ts#connect|connection:Database': 1,
      'src/db/desktop/readOnlyProject.ts#connect|domain-call:acceptedSchema': 1,
      'src/db/desktop/readOnlyProject.ts#withReadOnlyProject|domain-call:tryAcquireProjectLock': 1,
      'src/db/desktop/readOnlyProject.ts#withReadOnlyProject.lease|domain-call:projectLease': 1,
    },
  },
  {
    points: logs,
    test: 'electron/techLog.test.ts',
    required: [
      "expect(readFileSync(file, 'utf8')).not.toContain(secret)",
      'expect(JSON.stringify(recentTechLog(dir))).not.toContain(secret)',
      "expect(recentTechLog(dir).map((e) => e.outcome)).toEqual(['blocked', 'ok'])",
      "expect(readdirSync(dir).sort()).toEqual([ 'operations.jsonl', 'operations.jsonl.1', 'operations.jsonl.2', ])",
    ],
  },
];
export const cliEvidenceTests = groups.map((g) => g.test);
export function verifiedCliPoints(files) {
  const verified = new Map();
  for (const { test, required, points } of groups) {
    const evidence = historyTestProtection(files[test] ?? '', test);
    if (!evidence.skipped.length && required.every((key) => evidence.assertions[key]))
      for (const [key, count] of Object.entries(points)) verified.set(key, count);
  }
  return verified;
}
