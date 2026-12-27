import { useMemo } from 'react';
import { useDraftSelector, type DraftTextSource } from '../desktop/useDesktopDraftChannel';

// The active card reads every keystroke directly. Coalesce only document reflow,
// and publish a cleared or switched draft immediately.
export function useTextLayoutDraft(source: DraftTextSource | undefined, editingKey: string | null) {
  const layoutSource = useMemo(() => {
    if (!source || !editingKey) return source;
    return {
      getSnapshot: source.getSnapshot,
      subscribe(notify: () => void) {
        let timer: number | undefined;
        const unsubscribe = source.subscribe(() => {
          if (source.getSnapshot()?.unitId !== editingKey) {
            window.clearTimeout(timer);
            timer = undefined;
            notify();
          } else {
            timer ??= window.setTimeout(() => {
              timer = undefined;
              notify();
            }, 80);
          }
        });
        return () => {
          window.clearTimeout(timer);
          unsubscribe();
        };
      },
    };
  }, [source, editingKey]);
  return useDraftSelector(layoutSource, (draft) => draft);
}
