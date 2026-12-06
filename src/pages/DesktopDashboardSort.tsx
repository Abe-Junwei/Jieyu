import { useState } from 'react';
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, tf, useLocale } from '../i18n';
import {
  dashboardSortDirections,
  dashboardSortFields,
  type DashboardSort,
} from './dashboardSortOrder';

export function DesktopDashboardSort({
  assets = false,
  sort,
  onSort,
}: {
  assets?: boolean;
  sort: DashboardSort;
  onSort: (sort: DashboardSort) => void;
}) {
  const locale = useLocale();
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const fieldLabels = {
    name: t(locale, assets ? 'app.workspace.sort.name' : 'app.workspace.sort.title'),
    created: t(locale, 'app.workspace.sort.created'),
    modified: t(locale, assets ? 'app.workspace.sort.modified' : 'app.workspace.sort.activity'),
  };
  const directionLabels = {
    ascending: t(locale, 'app.workspace.sort.ascending'),
    descending: t(locale, 'app.workspace.sort.descending'),
  };
  const label = tf(locale, 'app.workspace.sort.current', {
    field: fieldLabels[sort.field],
    direction: directionLabels[sort.direction],
  });
  const items: ContextMenuItem[] = [
    ...dashboardSortFields.map((field): ContextMenuItem => ({
      label: fieldLabels[field],
      selectionState: field === sort.field ? 'selected' : 'unselected',
      selectionVariant: 'check',
      onClick: () => onSort({ ...sort, field }),
    })),
    ...dashboardSortDirections.map((direction, index): ContextMenuItem => ({
      label: directionLabels[direction],
      selectionState: direction === sort.direction ? 'selected' : 'unselected',
      selectionVariant: 'check',
      separatorBefore: index === 0,
      onClick: () => onSort({ ...sort, direction }),
    })),
  ];
  return (
    <>
      <button
        type="button"
        className="dashboard-sort"
        aria-label={tf(locale, 'app.workspace.sort.control', { current: label })}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        onMouseDown={(event) => {
          if (anchor) event.stopPropagation();
        }}
        onClick={(event) => {
          event.currentTarget.focus();
          const { left, bottom } = event.currentTarget.getBoundingClientRect();
          setAnchor(anchor ? null : { x: left, y: bottom + 4 });
        }}
      >
        <span>{label}</span>
        <JieyuIcon name="ChevronDown" />
      </button>
      {anchor && (
        <ContextMenu
          {...anchor}
          appearance="desktop-transcription"
          items={items}
          onClose={() => setAnchor(null)}
        />
      )}
    </>
  );
}
