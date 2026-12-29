import type { EditWrite } from '../../db/desktop/standaloneEdits';
import { z } from 'zod';
import { pointIdentifier as id, pointLabel as label } from '../../db/desktop/standalonePoint';
import { desktopOperations } from '../../db/desktop/operationContract';
import type { desktopCliEn } from '../../i18n/dictionaries/desktopCli';

export function editSummary(spec: EditWrite, dict: typeof desktopCliEn) {
  return {
    id: spec.id,
    domain: spec.command.split('.')[0],
    command: spec.command,
    branch:
      spec.command === 'notes.editUnits' ||
      spec.command === 'units.setManySkipProcessing' ||
      spec.command === 'units.setCertainty'
        ? 'batch'
        : 'single',
    revision: 1,
    purpose: dict[`cli.purpose.${spec.id}`],
    effect: 'projectWrite',
    entry: 'cli',
    availability: 'requiresProject',
    conditions: ['existingProject', 'supportedFormat', 'exclusiveAccess', 'explicitConfirmation'],
  };
}
export function editDetail(spec: EditWrite, dict: typeof desktopCliEn) {
  const common = {
    schemaVersion: z.literal(1),
    command: z.literal(spec.command),
    projectId: id,
    undo: z.literal('none'),
  };
  const base = {
    ...common,
    status: z.literal('preview'),
    confirmation: z.string().min(1),
  };
  const scope = { ...base, layerId: id, manuscriptId: id };
  const identity =
    spec.command === 'notes.editUnits'
      ? { noteIds: z.array(id).min(1) }
      : 'resultKey' in spec
        ? { [spec.resultKey]: id }
        : spec.command === 'units.language.mark' ||
            spec.command === 'units.record.update' ||
            spec.command === 'units.clearSourceRangeReview'
          ? { unitId: id }
          : spec.command === 'units.setSkipProcessing' ||
              spec.command === 'units.setManySkipProcessing' ||
              spec.command === 'units.setCertainty'
            ? { unitIds: z.array(id).min(1) }
            : spec.command === 'naming.edit'
              ? { presetId: id }
              : spec.command === 'layers.rename'
                ? { layerId: id }
                : spec.command === 'notes.create' || spec.command === 'notes.update'
                  ? { noteId: id }
                  : { pointId: id };
  const timeMs = z.int().nonnegative();
  const preview =
    'preview' in spec
      ? z.strictObject({ ...base, ...spec.preview })
      : spec.command === 'points.create'
        ? z.strictObject({ ...scope, timeMs, label })
        : spec.command === 'points.move'
          ? z.strictObject({ ...scope, pointId: id, timeMs, previousTimeMs: timeMs })
          : z.strictObject({ ...scope, pointId: id, label, previousLabel: label.nullable() });
  const output = z.union([
    preview,
    z.strictObject({ ...common, status: z.literal('committed'), ...identity }),
    z.strictObject({ ...common, status: z.enum(['not-submitted', 'conflict']) }),
  ]);
  const inputSchema = z.toJSONSchema(spec.schema, { target: 'draft-7' });
  return {
    ...editSummary(spec, dict),
    scope: 'project',
    protocol: 'json',
    projectWrite: true,
    network: false,
    undo: 'none',
    receipt: desktopOperations[spec.command].standaloneWrite!.receipt,
    preview: 'default',
    authorization: 'explicitConfirmation',
    confirmationLifetimeSeconds: 300,
    exitCodes: { success: 0, failed: 1, usageOrExpired: 2, busy: 3, invalid: 4, conflict: 6 },
    inputSchema,
    verifyInputSchema: inputSchema,
    outputSchema: z.toJSONSchema(output, { target: 'draft-7' }),
    examples: {
      valid: { operationId: 'unique-operation-id', projectId: 'project-id', ...spec.example },
      invalid: {},
      argv: [spec.command, 'sample-project', '--input', 'request.json', '--json'],
      commit: ['--confirm', '<confirmation>'],
      verify: ['--verify'],
    },
  };
}
