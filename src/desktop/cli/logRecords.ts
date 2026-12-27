import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDesktopOperation } from '../../db/desktop/operationContract';
import { z } from 'zod';
export const record = z.object({
  time: z.iso.datetime(),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  method: z
    .string()
    .refine(
      (m) =>
        ['startup', 'project.open', 'project.close', 'reopen'].includes(m) || isDesktopOperation(m),
    ),
  elapsedMs: z.int().nonnegative(),
  outcome: z.enum(['ok', 'failed', 'blocked', 'unknown']),
  category: z.enum(['sqlite', 'filesystem', 'other']).optional(),
  operationHash: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
});
export const fileName = 'operations.jsonl';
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
