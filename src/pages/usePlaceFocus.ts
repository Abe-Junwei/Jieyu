import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Place } from '../app/desktopProjectReadPageAccess';

export function usePlaceFocus(editing: string, places: Place[], select: (id: string) => void) {
  const restore = useRef<{ id: string | null; remove?: boolean } | null>(null);
  const add = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (editing !== 'place') return;
    // The legacy footer cannot stick above its form when the map fills the viewport.
    document
      .querySelector('.distribution-place-form > .directory-footer')
      ?.closest('form')
      ?.scrollIntoView?.({ block: 'nearest' });
  }, [editing]);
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
