export interface SegmentMenuCallbacks {
  onSplit?: (unitId: string, time?: number) => void;
  splitDisabledReason?: (unitId: string, time?: number) => string | undefined;
  canMerge?: (unitId: string) => boolean;
  onMerge?: (unitId: string) => void;
  onAssignTime?: (unitId: string) => void;
  onClearTime?: (unitId: string) => void;
  onAssociateAsset?: ((unitId: string) => void) | undefined;
}

/** Split and merge items for the segment menu. A sub-segment cannot merge. */
export function segmentMenuActions(
  menu: { unitId: string; sub?: true; splitTime?: number } | null,
  closeMenu: () => void,
  props: SegmentMenuCallbacks & {
    hasAudio?: boolean;
    units?: readonly { id: string; timed?: boolean }[];
  },
): {
  onAskAssociateAsset?: () => void;
  onAskSplit?: () => void;
  splitDisabledReason?: string | undefined;
  canMerge?: boolean;
  onAskMerge?: () => void;
  onAskAssign?: () => void;
  onAskClearTime?: () => void;
} {
  const unitId = menu?.unitId;
  const associate =
    unitId && props.onAssociateAsset
      ? { onAskAssociateAsset: () => props.onAssociateAsset?.(unitId) }
      : {};
  const split =
    props.onSplit === undefined || menu?.sub === true
      ? {}
      : {
          splitDisabledReason: unitId
            ? props.splitDisabledReason?.(unitId, menu?.splitTime)
            : undefined,
          onAskSplit: () => {
            closeMenu();
            if (unitId) props.onSplit?.(unitId, menu?.splitTime);
          },
        };
  const clear =
    props.onClearTime &&
    unitId !== undefined &&
    props.units?.find((unit) => unit.id === unitId)?.timed !== false
      ? {
          onAskClearTime: () => {
            closeMenu();
            props.onClearTime?.(unitId);
          },
        }
      : {};
  const assign =
    props.onAssignTime === undefined ||
    props.hasAudio !== true ||
    unitId === undefined ||
    props.units?.find((unit) => unit.id === unitId)?.timed !== false
      ? {}
      : {
          onAskAssign: () => {
            closeMenu();
            props.onAssignTime?.(unitId);
          },
        };
  if (props.onMerge === undefined || menu?.sub === true)
    return { ...associate, ...split, ...assign, ...clear };
  const allowed = unitId !== undefined && menu?.sub !== true && props.canMerge?.(unitId) === true;
  return {
    ...associate,
    ...split,
    ...assign,
    ...clear,
    canMerge: allowed,
    onAskMerge: () => {
      closeMenu();
      if (allowed && unitId) props.onMerge?.(unitId);
    },
  };
}

/** An unselected context target is a single action; selected targets retain the exact set. */
export function segmentMenuTargets(
  unitId: string,
  selectedIds: readonly string[],
  validIds: readonly string[],
): string[] {
  const valid = new Set(validIds);
  if (!valid.has(unitId)) return [];
  const selected = [...new Set(selectedIds)];
  if (!selected.includes(unitId)) return [unitId];
  return selected.every((id) => valid.has(id)) ? selected : [];
}
