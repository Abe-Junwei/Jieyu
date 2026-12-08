/**
 * Completion plan for one pending alignment. Formal times stay on the old clock until a later
 * transaction applies this result.
 *
 * Coverage on the old clock is the closed interval [-offset, duration - offset]. A positive-length
 * span is kept only when the overlap has positive length; touching a boundary does not become a
 * zero-length segment. A child is clipped to its parent's retained old interval, and a deleted
 * parent deletes the subtree. `deleteUnitIds` is leaf-first because `deleteUnitTree` removes one
 * row, not its children.
 */

export interface AlignmentPlanUnit {
  id: string;
  parentId?: string | null;
  startMs: number | null;
  endMs: number | null;
}

export interface AlignmentPlanPoint {
  id: string;
  timeMs: number;
}

export interface AlignmentPlanInput {
  units: readonly AlignmentPlanUnit[];
  points: readonly AlignmentPlanPoint[];
  offsetMs: number;
  durationMs: number;
  /** Untimed rows the user chose to drop. Timed ids in this list are ignored. */
  excludedUntimedIds?: readonly string[];
}

export interface MappedAlignmentUnit {
  id: string;
  /** Times on the new recording. */
  startMs: number;
  endMs: number;
  /** This crop shortens the old span. Applying the plan ORs this with the stored review flag. */
  review: boolean;
}

export interface MappedAlignmentPoint {
  id: string;
  timeMs: number;
}

export interface SourceAlignmentPlan {
  /** False when the numbers or the parent graph cannot be applied. Nothing is then listed for deletion. */
  valid: boolean;
  coverage: { startMs: number; endMs: number } | null;
  mappedUnits: MappedAlignmentUnit[];
  mappedPoints: MappedAlignmentPoint[];
  /** Physical unit deletes, leaves first. Includes excluded untimed text and a deleted parent's subtree. */
  deleteUnitIds: string[];
  deletePointIds: string[];
  keptUntimedIds: string[];
  /** At least one timed unit is mapped. Points alone do not count. */
  confirmable: boolean;
  /** Nothing is deleted or shortened, and at least one timed span or point is mapped. */
  fits: boolean;
  contained: number;
  crossing: number;
  outside: number;
  /** Deleted because the user excluded an untimed ancestor (including its descendants). */
  excluded: number;
  untimed: number;
  timed: number;
}

interface Span {
  startMs: number;
  endMs: number;
}

interface PlanNode {
  id: string;
  parentId: string | null;
  startMs: number | null;
  endMs: number | null;
}

type Decision =
  | { kind: 'mapped'; startMs: number; endMs: number; review: boolean }
  | { kind: 'delete'; timed: boolean; excluded: boolean }
  | { kind: 'untimed' };

interface Forest {
  nodes: PlanNode[];
  byId: Map<string, PlanNode>;
  children: Map<string, string[]>;
  roots: string[];
}

export function planSourceAlignment(input: AlignmentPlanInput): SourceAlignmentPlan {
  const coverage = coverageOf(input.offsetMs, input.durationMs);
  const forest = coverage === null ? null : indexForest(input.units);
  const points = forest === null ? null : indexPoints(input.points);
  if (coverage === null || forest === null || points === null) return blocked();

  const decisions = new Map<string, Decision>();
  const walked = walkForest(forest, coverage, input.offsetMs, decisions);
  if (!walked || decisions.size !== forest.nodes.length) return blocked();
  applyExclusions(forest, decisions, input.excludedUntimedIds ?? []);

  const mappedUnits: MappedAlignmentUnit[] = [];
  const deleteUnitIds: string[] = [];
  const seen = new Set<string>();
  for (const rootId of forest.roots) {
    collect(forest, rootId, decisions, mappedUnits, deleteUnitIds, seen);
  }

  const mappedPoints: MappedAlignmentPoint[] = [];
  const deletePointIds: string[] = [];
  for (const point of points) {
    if (point.timeMs >= coverage.startMs && point.timeMs <= coverage.endMs) {
      const timeMs = point.timeMs + input.offsetMs;
      if (!Number.isSafeInteger(timeMs)) return blocked();
      mappedPoints.push({ id: point.id, timeMs });
    } else {
      deletePointIds.push(point.id);
    }
  }

  const keptUntimedIds = forest.nodes
    .filter((node) => decisions.get(node.id)?.kind === 'untimed')
    .map((node) => node.id);
  const counts = countDecisions(decisions, mappedPoints.length, deletePointIds.length);
  return {
    valid: true,
    coverage,
    mappedUnits,
    mappedPoints,
    deleteUnitIds,
    deletePointIds,
    keptUntimedIds,
    confirmable: mappedUnits.length > 0,
    fits:
      deleteUnitIds.length === 0 &&
      deletePointIds.length === 0 &&
      counts.crossing === 0 &&
      counts.contained > 0,
    ...counts,
    untimed: keptUntimedIds.length,
  };
}

function blocked(): SourceAlignmentPlan {
  return {
    valid: false,
    coverage: null,
    mappedUnits: [],
    mappedPoints: [],
    deleteUnitIds: [],
    deletePointIds: [],
    keptUntimedIds: [],
    confirmable: false,
    fits: false,
    contained: 0,
    crossing: 0,
    outside: 0,
    excluded: 0,
    untimed: 0,
    timed: 0,
  };
}

function coverageOf(offsetMs: number, durationMs: number): Span | null {
  if (!Number.isSafeInteger(offsetMs) || !Number.isSafeInteger(durationMs) || durationMs < 0) {
    return null;
  }
  const startMs = -offsetMs;
  const endMs = durationMs - offsetMs;
  if (!Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs) || endMs < startMs) {
    return null;
  }
  return { startMs, endMs };
}

function indexForest(units: readonly AlignmentPlanUnit[]): Forest | null {
  const byId = new Map<string, PlanNode>();
  const nodes: PlanNode[] = [];
  for (const unit of units) {
    if (unit.id === '' || byId.has(unit.id)) return null;
    const node: PlanNode = {
      id: unit.id,
      parentId:
        unit.parentId === undefined || unit.parentId === null || unit.parentId === ''
          ? null
          : unit.parentId,
      startMs: unit.startMs,
      endMs: unit.endMs,
    };
    byId.set(unit.id, node);
    nodes.push(node);
  }
  const children = new Map<string, string[]>();
  const roots: string[] = [];
  for (const node of nodes) {
    if (node.parentId === null) {
      roots.push(node.id);
      continue;
    }
    const parent = byId.get(node.parentId);
    if (parent === undefined) return null;
    const list = children.get(parent.id) ?? [];
    list.push(node.id);
    children.set(parent.id, list);
  }
  return { nodes, byId, children, roots };
}

function indexPoints(points: readonly AlignmentPlanPoint[]): AlignmentPlanPoint[] | null {
  const seen = new Set<string>();
  for (const point of points) {
    if (point.id === '' || seen.has(point.id) || !Number.isSafeInteger(point.timeMs)) return null;
    seen.add(point.id);
  }
  return [...points];
}

function spanOf(node: PlanNode): Span | null | 'bad' {
  if (node.startMs === null || node.endMs === null) return null;
  if (
    !Number.isSafeInteger(node.startMs) ||
    !Number.isSafeInteger(node.endMs) ||
    node.endMs < node.startMs
  ) {
    return 'bad';
  }
  return { startMs: node.startMs, endMs: node.endMs };
}

/** Positive-length overlap, or a zero-length span whose instant lies in the closed window. */
function clip(span: Span, window: Span): Span | null {
  if (span.startMs === span.endMs) {
    if (span.startMs >= window.startMs && span.startMs <= window.endMs) return span;
    return null;
  }
  const startMs = Math.max(span.startMs, window.startMs);
  const endMs = Math.min(span.endMs, window.endMs);
  if (endMs <= startMs) return null;
  return { startMs, endMs };
}

function walkForest(
  forest: Forest,
  coverage: Span,
  offsetMs: number,
  decisions: Map<string, Decision>,
): boolean {
  const stack = new Set<string>();
  for (const rootId of forest.roots) {
    if (!visit(forest, rootId, coverage, false, offsetMs, decisions, stack)) return false;
  }
  return true;
}

function visit(
  forest: Forest,
  id: string,
  window: Span,
  parentDeleted: boolean,
  offsetMs: number,
  decisions: Map<string, Decision>,
  stack: Set<string>,
): boolean {
  if (stack.has(id)) return false;
  if (decisions.has(id)) return true;
  const node = forest.byId.get(id);
  if (node === undefined) return false;
  stack.add(id);
  const span = spanOf(node);
  if (span === 'bad') return false;
  const childWindow = decide(node, span, window, parentDeleted, offsetMs, decisions);
  if (childWindow === 'bad') return false;
  for (const childId of forest.children.get(id) ?? []) {
    if (
      !visit(
        forest,
        childId,
        childWindow ?? window,
        childWindow === null,
        offsetMs,
        decisions,
        stack,
      )
    ) {
      return false;
    }
  }
  stack.delete(id);
  return true;
}

/**
 * The old-clock span children inherit.
 * Null means this node is deleted, so its children are deleted too.
 */
function decide(
  node: PlanNode,
  span: Span | null,
  window: Span,
  parentDeleted: boolean,
  offsetMs: number,
  decisions: Map<string, Decision>,
): Span | null | 'bad' {
  if (parentDeleted) {
    decisions.set(node.id, { kind: 'delete', timed: span !== null, excluded: false });
    return null;
  }
  if (span === null) {
    decisions.set(node.id, { kind: 'untimed' });
    return window;
  }
  const clipped = clip(span, window);
  if (clipped === null) {
    decisions.set(node.id, { kind: 'delete', timed: true, excluded: false });
    return null;
  }
  const startMs = clipped.startMs + offsetMs;
  const endMs = clipped.endMs + offsetMs;
  if (!Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs)) return 'bad';
  decisions.set(node.id, {
    kind: 'mapped',
    startMs,
    endMs,
    review: clipped.startMs !== span.startMs || clipped.endMs !== span.endMs,
  });
  return clipped;
}

function applyExclusions(
  forest: Forest,
  decisions: Map<string, Decision>,
  excludedUntimedIds: readonly string[],
): void {
  const excluded = new Set(excludedUntimedIds);
  for (const node of forest.nodes) {
    const decision = decisions.get(node.id);
    if (
      decision === undefined ||
      decision.kind === 'delete' ||
      !excludedByAncestor(forest, decisions, excluded, node.id)
    ) {
      continue;
    }
    decisions.set(node.id, {
      kind: 'delete',
      timed: decision.kind === 'mapped',
      excluded: true,
    });
  }
}

function excludedByAncestor(
  forest: Forest,
  decisions: Map<string, Decision>,
  excluded: ReadonlySet<string>,
  id: string,
): boolean {
  let current: string | null = id;
  const seen = new Set<string>();
  while (current !== null && !seen.has(current)) {
    seen.add(current);
    const node = forest.byId.get(current);
    if (node === undefined) return false;
    const untimed = node.startMs === null || node.endMs === null;
    if (untimed && excluded.has(current)) return true;
    if (current !== id && decisions.get(current)?.kind === 'delete') return true;
    current = node.parentId;
  }
  return false;
}

function collect(
  forest: Forest,
  id: string,
  decisions: Map<string, Decision>,
  mappedUnits: MappedAlignmentUnit[],
  deleteUnitIds: string[],
  seen: Set<string>,
): void {
  if (seen.has(id)) return;
  seen.add(id);
  const decision = decisions.get(id);
  if (decision?.kind === 'mapped') {
    mappedUnits.push({
      id,
      startMs: decision.startMs,
      endMs: decision.endMs,
      review: decision.review,
    });
  }
  for (const childId of forest.children.get(id) ?? []) {
    collect(forest, childId, decisions, mappedUnits, deleteUnitIds, seen);
  }
  if (decision?.kind === 'delete') deleteUnitIds.push(id);
}

function countDecisions(
  decisions: Map<string, Decision>,
  mappedPointCount: number,
  deletedPointCount: number,
): { contained: number; crossing: number; outside: number; excluded: number; timed: number } {
  let contained = mappedPointCount;
  let crossing = 0;
  let outside = deletedPointCount;
  let excluded = 0;
  let excludedTimed = 0;
  for (const decision of decisions.values()) {
    if (decision.kind === 'mapped' && decision.review) crossing += 1;
    else if (decision.kind === 'mapped') contained += 1;
    else if (decision.kind === 'delete' && decision.excluded) {
      excluded += 1;
      if (decision.timed) excludedTimed += 1;
    } else if (decision.kind === 'delete' && decision.timed) outside += 1;
  }
  return {
    contained,
    crossing,
    outside,
    excluded,
    timed: contained + crossing + outside + excludedTimed,
  };
}
