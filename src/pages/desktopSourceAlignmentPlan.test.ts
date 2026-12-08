import { describe, expect, it } from 'vitest';
import { diagnoseSourceAlignment } from './desktopSourceAlignment';
import { planSourceAlignment, type AlignmentPlanUnit } from './desktopSourceAlignmentPlan';

const OFFSET = -600_000;
const DURATION = 10_000;

function unit(
  id: string,
  startMs: number | null,
  endMs: number | null,
  parentId: string | null = null,
): AlignmentPlanUnit {
  return { id, parentId, startMs, endMs };
}

describe('planSourceAlignment', () => {
  it('maps the millisecond family and keeps boundary points', () => {
    const plan = planSourceAlignment({
      units: [
        unit('parent', 598_000, 610_000),
        unit('touch', 598_000, 600_000, 'parent'),
        unit('cross', 599_000, 604_000, 'parent'),
        unit('inside', 604_000, 610_000, 'parent'),
      ],
      points: [
        { id: 'start', timeMs: 600_000 },
        { id: 'end', timeMs: 610_000 },
        { id: 'before', timeMs: 599_999 },
      ],
      offsetMs: OFFSET,
      durationMs: DURATION,
    });

    expect(plan).toMatchObject({
      valid: true,
      coverage: { startMs: 600_000, endMs: 610_000 },
      mappedUnits: [
        { id: 'parent', startMs: 0, endMs: 10_000, review: true },
        { id: 'cross', startMs: 0, endMs: 4_000, review: true },
        { id: 'inside', startMs: 4_000, endMs: 10_000, review: false },
      ],
      mappedPoints: [
        { id: 'start', timeMs: 0 },
        { id: 'end', timeMs: 10_000 },
      ],
      deleteUnitIds: ['touch'],
      deletePointIds: ['before'],
      keptUntimedIds: [],
      confirmable: true,
      fits: false,
      contained: 3,
      crossing: 2,
      outside: 2,
      excluded: 0,
      untimed: 0,
      timed: 7,
    });
  });

  it('deletes a subtree with the parent and lists leaves first', () => {
    const buried = planSourceAlignment({
      units: [unit('parent', 0, 1_000), unit('child', 604_000, 610_000, 'parent')],
      points: [],
      offsetMs: OFFSET,
      durationMs: DURATION,
    });
    expect(buried.deleteUnitIds).toEqual(['child', 'parent']);
    expect(buried.mappedUnits).toEqual([]);
    expect(buried.confirmable).toBe(false);
    expect(buried.outside).toBe(2);

    const chain = planSourceAlignment({
      units: [
        unit('parent', 6_000, 6_010),
        unit('child', 6_000, 6_010, 'parent'),
        unit('grand', 6_000, 6_010, 'child'),
      ],
      points: [],
      offsetMs: 0,
      durationMs: 5_000,
    });
    expect(chain.deleteUnitIds).toEqual(['grand', 'child', 'parent']);
  });

  it('clips a descendant to the retained parent interval', () => {
    const plan = planSourceAlignment({
      units: [
        unit('parent', 598_000, 610_000),
        unit('child', 604_000, 610_000, 'parent'),
        unit('grand', 603_000, 606_000, 'child'),
        unit('miss', 600_000, 603_000, 'child'),
      ],
      points: [],
      offsetMs: OFFSET,
      durationMs: DURATION,
    });
    expect(plan.mappedUnits).toEqual([
      { id: 'parent', startMs: 0, endMs: 10_000, review: true },
      { id: 'child', startMs: 4_000, endMs: 10_000, review: false },
      { id: 'grand', startMs: 4_000, endMs: 6_000, review: true },
    ]);
    expect(plan.deleteUnitIds).toEqual(['miss']);
  });

  it('keeps untimed text unless the user excludes it or its parent is deleted', () => {
    const units = [
      unit('sentence', 100, 200),
      unit('note', null, null, 'sentence'),
      unit('gloss', null, null, 'note'),
    ];
    const kept = planSourceAlignment({ units, points: [], offsetMs: 0, durationMs: 5_000 });
    expect(kept.keptUntimedIds).toEqual(['note', 'gloss']);
    expect(kept.deleteUnitIds).toEqual([]);
    expect(kept.fits).toBe(true);

    const excluded = planSourceAlignment({
      units,
      points: [],
      offsetMs: 0,
      durationMs: 5_000,
      excludedUntimedIds: ['note'],
    });
    expect(excluded.deleteUnitIds).toEqual(['gloss', 'note']);
    expect(excluded.keptUntimedIds).toEqual([]);
    expect(excluded.excluded).toBe(2);
    expect(excluded.outside).toBe(0);
    expect(excluded.confirmable).toBe(true);
    expect(excluded.fits).toBe(false);

    const excludedWithTimedChild = planSourceAlignment({
      units: [
        unit('sentence', 100, 200),
        unit('note', null, null),
        unit('child', 300, 400, 'note'),
      ],
      points: [],
      offsetMs: 0,
      durationMs: 5_000,
      excludedUntimedIds: ['note'],
    });
    expect(excludedWithTimedChild.deleteUnitIds).toEqual(['child', 'note']);
    expect(excludedWithTimedChild.excluded).toBe(2);
    expect(excludedWithTimedChild.outside).toBe(0);
    expect(excludedWithTimedChild.timed).toBe(2);

    const timedExcluded = planSourceAlignment({
      units: [unit('sentence', 100, 200)],
      points: [],
      offsetMs: 0,
      durationMs: 5_000,
      excludedUntimedIds: ['sentence'],
    });
    expect(timedExcluded.deleteUnitIds).toEqual([]);
    expect(timedExcluded.fits).toBe(true);

    const orphanText = planSourceAlignment({
      units: [unit('parent', 9_000, 9_010), unit('note', null, null, 'parent')],
      points: [],
      offsetMs: 0,
      durationMs: 5_000,
    });
    expect(orphanText.deleteUnitIds).toEqual(['note', 'parent']);
    expect(orphanText.outside).toBe(1);
  });

  it('keeps a zero-length instant (defensive: schema requires end_ms > start_ms) and deletes a positive span that only touches', () => {
    const instant = planSourceAlignment({
      units: [unit('instant', 0, 0)],
      points: [{ id: 'only', timeMs: 0 }],
      offsetMs: 0,
      durationMs: 5_000,
    });
    expect(instant.mappedUnits).toEqual([{ id: 'instant', startMs: 0, endMs: 0, review: false }]);
    expect(instant.confirmable).toBe(true);
    expect(instant.fits).toBe(true);

    const touch = planSourceAlignment({
      units: [unit('edge', -10, 0)],
      points: [],
      offsetMs: 0,
      durationMs: 5_000,
    });
    expect(touch.mappedUnits).toEqual([]);
    expect(touch.deleteUnitIds).toEqual(['edge']);
    expect(touch.confirmable).toBe(false);

    const pointsOnly = planSourceAlignment({
      units: [],
      points: [{ id: 'p', timeMs: 0 }],
      offsetMs: 0,
      durationMs: 5_000,
    });
    expect(pointsOnly.fits).toBe(true);
    expect(pointsOnly.confirmable).toBe(false);
  });

  it('refuses a plan that cannot be applied and lists nothing to delete', () => {
    const outside = [unit('late', 6_000, 6_010)];
    expect(
      planSourceAlignment({ units: outside, points: [], offsetMs: 1.5, durationMs: 5_000 }).valid,
    ).toBe(false);
    expect(
      planSourceAlignment({ units: outside, points: [], offsetMs: 1.5, durationMs: 5_000 })
        .deleteUnitIds,
    ).toEqual([]);
    expect(
      planSourceAlignment({ units: outside, points: [], offsetMs: 0, durationMs: -1 }).valid,
    ).toBe(false);
    expect(
      planSourceAlignment({
        units: [unit('a', 0, 10, 'b'), unit('b', 0, 10, 'a')],
        points: [],
        offsetMs: 0,
        durationMs: 5_000,
      }).deleteUnitIds,
    ).toEqual([]);
    expect(
      planSourceAlignment({
        units: [unit('a', 0, 10), unit('a', 20, 30)],
        points: [],
        offsetMs: 0,
        durationMs: 5_000,
      }).valid,
    ).toBe(false);
    expect(
      planSourceAlignment({
        units: [unit('backwards', 30, 10)],
        points: [],
        offsetMs: 0,
        durationMs: 5_000,
      }).valid,
    ).toBe(false);
    expect(
      planSourceAlignment({
        units: [unit('orphan', 0, 10, 'missing-parent')],
        points: [],
        offsetMs: 0,
        durationMs: 5_000,
      }),
    ).toMatchObject({ valid: false, deleteUnitIds: [] });
    expect(
      planSourceAlignment({
        units: [],
        points: [],
        offsetMs: -(Number.MAX_SAFE_INTEGER - 1),
        durationMs: Number.MAX_SAFE_INTEGER,
      }).valid,
    ).toBe(false);
  });

  it('summarizes diagnosis from the plan, including a child of a deleted parent', () => {
    expect(diagnoseSourceAlignment([{ startMs: -10, endMs: 0 }], [], 0, 5_000)).toMatchObject({
      outside: 1,
      crossing: 0,
      fits: false,
      confirmable: false,
    });
    expect(diagnoseSourceAlignment([{ startMs: 5_000, endMs: 5_010 }], [], 0, 5_000)).toMatchObject(
      { outside: 1, crossing: 0 },
    );
    expect(
      diagnoseSourceAlignment([], [{ timeMs: 0 }, { timeMs: 5_000 }, { timeMs: -1 }], 0, 5_000),
    ).toMatchObject({
      contained: 2,
      outside: 1,
      fits: false,
      confirmable: false,
    });
    expect(
      diagnoseSourceAlignment(
        [
          { id: 'parent', startMs: 0, endMs: 1_000 },
          { id: 'child', parentId: 'parent', startMs: 604_000, endMs: 610_000 },
        ],
        [],
        OFFSET,
        DURATION,
      ),
    ).toMatchObject({
      outside: 2,
      contained: 0,
      crossing: 0,
      confirmable: false,
    });
    expect(
      diagnoseSourceAlignment(
        [
          { startMs: 100, endMs: 200 },
          { id: 'unit-0', startMs: 300, endMs: 400 },
        ],
        [],
        0,
        5_000,
      ),
    ).toMatchObject({
      contained: 2,
      fits: true,
      confirmable: true,
    });
  });
});
