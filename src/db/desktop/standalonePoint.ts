import type Database from 'better-sqlite3';
import { z } from 'zod';
import { publicIdentifier, publicLabel } from './formalText';
import { desktopOperations } from './operationContract';
import { withEditReceipt } from './editReceipts';
import {
  checkPointLabel,
  checkPointSlot,
  createPoint,
  getPoint,
  movePoint,
  updatePointLabel,
  type Point,
} from './points';

type Db = InstanceType<typeof Database>;
export const pointIdentifier = z.string().regex(publicIdentifier);
export const pointLabel = z
  .string()
  .regex(publicLabel)
  .regex(/^[^\0\uD800-\uDFFF]*$/u);
const common = { projectId: pointIdentifier, operationId: pointIdentifier };
const timeMs = z.int().nonnegative();
const create = z.strictObject({
  ...common,
  layerId: pointIdentifier,
  timeMs,
  label: pointLabel.optional(),
});
const move = z.strictObject({ ...common, id: pointIdentifier, timeMs });
const update = z.strictObject({ ...common, id: pointIdentifier, label: pointLabel });
export const pointWrites = [
  {
    command: 'points.create',
    id: 'cli.pointCreate',
    schema: create,
    example: { layerId: 'point-layer', timeMs: 1200, label: 'clap' },
  },
  {
    command: 'points.move',
    id: 'cli.pointMove',
    schema: move,
    example: { id: 'point-id', timeMs: 1500 },
  },
  {
    command: 'points.updateLabel',
    id: 'cli.pointLabel',
    schema: update,
    example: { id: 'point-id', label: 'clap' },
  },
] as const;
export type PointWrite = (typeof pointWrites)[number];

export function checkedPoint(method: PointWrite['command'], request: unknown) {
  const contract = desktopOperations[method];
  const access = contract.standaloneWrite;
  if (
    access?.method !== method ||
    access.preview !== 'required' ||
    access.operationId !== 'required'
  )
    throw Error();
  const spec = pointWrites.find((s) => s.command === method)!;
  const { projectId, ...input } = spec.schema.parse(request);
  contract.check(input);
  const kind = access.receipt;
  if (kind === 'pointCreate' && 'layerId' in input) return { projectId, input, kind, method };
  if (kind === 'pointMove' && 'id' in input && 'timeMs' in input)
    return { projectId, input, kind, method };
  if (kind === 'pointLabel' && 'id' in input && 'label' in input)
    return { projectId, input, kind, method };
  throw Error();
}
export type PointAction = ReturnType<typeof checkedPoint>;

export function pointPreview(db: Db, { kind, input }: PointAction) {
  if (kind === 'pointCreate') {
    const manuscriptId = checkPointSlot(db, input.layerId, input.timeMs);
    return {
      manuscriptId: pointIdentifier.parse(manuscriptId),
      layerId: input.layerId,
      timeMs: input.timeMs,
      label: input.label ?? '',
    };
  }
  const before = kind === 'pointLabel' ? checkPointLabel(db, input.id) : getPoint(db, input.id);
  if (!before) throw Error();
  const target = {
    pointId: before.id,
    layerId: pointIdentifier.parse(before.layerId),
    manuscriptId: pointIdentifier.parse(before.manuscriptId),
  };
  if (kind === 'pointMove') {
    checkPointSlot(db, before.layerId, input.timeMs, before.id);
    return { ...target, previousTimeMs: timeMs.parse(before.timeMs), timeMs: input.timeMs };
  }
  return {
    ...target,
    previousLabel: pointLabel.safeParse(before.label).data ?? null,
    label: input.label,
  };
}

export function savePoint(db: Db, { kind, input }: PointAction) {
  return withEditReceipt<Point>(
    db,
    {
      operationId: input.operationId,
      kind,
      payload: input,
      manuscriptId: (point) => point.manuscriptId,
    },
    () => {
      if (kind === 'pointCreate') return createPoint(db, { ...input, label: input.label ?? '' });
      if (kind === 'pointMove') return movePoint(db, input);
      return updatePointLabel(db, input);
    },
  );
}
