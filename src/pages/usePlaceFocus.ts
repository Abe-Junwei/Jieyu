import { useEffect, useRef } from 'react';
import type { Place } from '../app/desktopProjectReadPageAccess';

export function usePlaceFocus(editing: string, places: Place[], select: (id: string) => void) {
  const restore = useRef<{ id: string | null; remove?: boolean } | null>(null);
  const add = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const target = restore.current;
    if (!target) return;
    if (editing === 'place' && target.remove) {
      document
        .querySelector<HTMLButtonElement>('.distribution-place-form [data-delete-place]')
        ?.focus();
      restore.current = null;
    }
    if (editing) return;
    restore.current = null;
    const place = target.id === '' ? places.at(-1) : places.find((p) => p.id === target.id);
    if (!place) {
      select('');
      add.current?.focus();
      return;
    }
    const row = document.getElementById('place-' + place.id);
    const group = row?.closest('details');
    if (group) group.open = true;
    select(place.id);
    row
      ?.querySelector<HTMLButtonElement>(
        target.remove ? '[data-delete-place]' : '[data-edit-place], button:last-child',
      )
      ?.focus();
  }, [editing, places, select]);
  return { add, restore };
}
