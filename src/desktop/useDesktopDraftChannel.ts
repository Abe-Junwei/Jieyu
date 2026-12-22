import { useSyncExternalStore, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { DesktopTextDraft } from './desktopTextDraft';

export interface DraftTextSource {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => DesktopTextDraft | null;
}

const idle = () => () => {};

export function useDraftSelector<T>(
  source: DraftTextSource | undefined,
  select: (draft: DesktopTextDraft | null) => T,
) {
  return useSyncExternalStore(source?.subscribe ?? idle, () =>
    select(source?.getSnapshot() ?? null),
  );
}

// The writer and structural commands read the same ref the editor publishes.
// Never copy the last workspace render back over a newer composition update.
export function useDesktopDraftChannel(local: boolean) {
  const draftRef = useRef<DesktopTextDraft | null>(null);
  const [, render] = useState(0);
  const [listeners] = useState(() => new Set<() => void>());
  const [source] = useState<DraftTextSource>(() => ({
    getSnapshot: () => draftRef.current,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  }));
  // Starting a write changes only the indicator. Completion also publishes the
  // resulting conflict, retry and held state to the workspace.
  const notifySaving = (started: boolean) => {
    if (!local || !started) render((version) => version + 1);
    listeners.forEach((notify) => notify());
  };
  const show = (next: DesktopTextDraft | null, typing = false) => {
    const previous = draftRef.current;
    draftRef.current = next;
    if (!local || !typing || !next || (previous && previous.unitId !== next.unitId))
      render((version) => version + 1);
    if (local) listeners.forEach((notify) => notify());
  };
  return { draftRef, show, notifySaving, source: local ? source : undefined };
}

interface Commands {
  leave: (go: () => void, cancel?: () => void) => void;
  commit: () => Promise<boolean>;
  persistForStructure: () => Promise<boolean>;
  textBasis: (unitId: string) => DesktopTextDraft['draftBasis'];
}

// Long-lived consumers must use the commands from the latest committed workspace.
export function useDraftCommands<T extends Commands & { unknown: boolean }>(
  actions: T,
  source: DraftTextSource | undefined,
  draft: RefObject<DesktopTextDraft | null>,
  held: (draft: DesktopTextDraft) => boolean,
  flying: RefObject<boolean>,
) {
  const latest = useRef(actions);
  useLayoutEffect(() => {
    latest.current = actions;
  });
  const [commands] = useState<Commands>(() => ({
    leave: (...args) => latest.current.leave(...args),
    commit: () => latest.current.commit(),
    persistForStructure: () => latest.current.persistForStructure(),
    textBasis: (key) => latest.current.textBasis(key),
  }));
  const pending = () => draft.current !== null && !held(draft.current);
  return {
    ...actions,
    ...(source ? commands : {}),
    source,
    get draft() {
      return draft.current;
    },
    get saving() {
      return flying.current;
    },
    get pending() {
      return pending();
    },
    get canRetry() {
      return actions.unknown || pending();
    },
  };
}
