import type { Locale } from '../i18n';

export const dashboardSortFields = ['name', 'created', 'modified'] as const;
export const dashboardSortDirections = ['ascending', 'descending'] as const;

export type DashboardSort = {
  field: (typeof dashboardSortFields)[number];
  direction: (typeof dashboardSortDirections)[number];
};

export const defaultDashboardSort: DashboardSort = {
  field: 'modified',
  direction: 'descending',
};

export function sortDashboardItems<Item>(
  items: readonly Item[],
  sort: DashboardSort,
  locale: Locale,
  sortValue: (item: Item, field: DashboardSort['field']) => string,
  id: (item: Item) => string,
): Item[] {
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  const direction = sort.direction === 'ascending' ? 1 : -1;
  return items
    .map((item) => ({ item, value: sortValue(item, sort.field) }))
    .sort((a, b) => {
      const order =
        sort.field === 'name' ? collator.compare(a.value, b.value) : a.value.localeCompare(b.value);
      return order * direction || id(a.item).localeCompare(id(b.item));
    })
    .map(({ item }) => item);
}
