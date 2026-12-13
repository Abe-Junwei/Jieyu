import type Database from 'better-sqlite3';
import { clearsHistory, desktopOperations, type DesktopOperations } from './operationContract';
import { sourceEditScopes } from './historyInvalidation';
import { rejectDisabledSourceEdit, rejectPendingSourceEdit } from './sourceAlignmentGuard';

/** Run before an operation can invalidate history, including scoped and legacy entry points. */
export function assertSourceAlignmentOperation(
  db: InstanceType<typeof Database>,
  method: keyof DesktopOperations,
  input: Record<string, unknown>,
): void {
  if (/SourceAlignment$/.test(method) || method.startsWith('history.')) return;
  const read =
    /\.(get|list\w*|read\w*|inspect\w*|preview\w*|\w+Preview|location|overview|search\w*)$/;
  if (read.test(method)) return;
  // These methods can target units without a units.* namespace.
  const scopedMethod =
    method.startsWith('speakers.') || method === 'notes.editUnits' ? `units.${method}` : method;
  const scopes = sourceEditScopes(db, scopedMethod, input);
  for (const scope of scopes) {
    if (!scope.startsWith('manuscript/')) continue;
    const id = scope.slice(11);
    rejectDisabledSourceEdit(db, id);
    if (
      method.startsWith('layers.') &&
      (clearsHistory(desktopOperations[method].undo) ||
        method === 'layers.replaceLaneLocks' ||
        method === 'layers.clearLaneLocks')
    )
      rejectPendingSourceEdit(db, id);
  }
}
