import { readOpenProjectSession, type OpenedProject } from './openProjectSession';
import type { DesktopReadHost } from './projectReadHost';

export type ProjectClosePhase =
  | 'pendingAction'
  | 'checking'
  | 'history'
  | 'drafts'
  | 'saving'
  | 'saveFailed'
  | 'invalid'
  | 'saveUnknown'
  | 'conflict'
  | 'busy'
  | 'recording'
  | 'changed'
  | 'closing'
  | 'closeFailed'
  | 'releaseFailed'
  | 'closeUnknown'
  | 'refreshFailed';
export type ProjectCloseAction =
  | 'cancel'
  | 'close'
  | 'save'
  | 'discard'
  | 'retrySave'
  | 'edit'
  | 'verifySave'
  | 'review'
  | 'recording'
  | 'retryClose'
  | 'retryRelease'
  | 'verifyClose'
  | 'refresh'
  | 'home';
export interface ProjectCloseState {
  phase: ProjectClosePhase;
  title: string;
  draftAreas?: string[];
  savedAreas?: string[];
}
export type ProjectCloseRequest = {
  entry: OpenedProject;
  trigger: HTMLElement;
  session: string | null;
};
type Listener = (request: ProjectCloseRequest) => void;
let listener: Listener | undefined;
export function subscribeProjectClose(next: Listener) {
  listener = next;
  return () => {
    if (listener === next) listener = undefined;
  };
}
export function requestProjectClose(entry: OpenedProject, trigger: HTMLElement) {
  listener?.({ entry, trigger, session: readOpenProjectSession() });
}

export type DraftResult = 'saved' | 'invalid' | 'saveFailed' | 'saveUnknown' | 'conflict';
export interface CloseDraft {
  area: string;
  version: object;
  unknown?: boolean;
  conflict?: boolean;
  save: () => Promise<DraftResult>;
}
export interface CloseEditor {
  busy: boolean;
  pendingAction?: boolean;
  drafts: CloseDraft[];
  restore?: () => void;
  clearNavigation?: () => void;
}
type Target = CloseEditor & { current: boolean; session: string | null };
interface Environment {
  host: Pick<DesktopReadHost, 'inspectProjectClose' | 'closeProjectSession'>;
  read: () => Target | null;
  show: (phase: ProjectClosePhase, areas: string[], savedAreas: string[]) => void;
  dismiss: (edit: boolean) => void;
  removeRow: () => void;
  closed: () => void;
  refresh: () => Promise<boolean>;
  home: () => void;
  afterSave: (saved: boolean) => Promise<void>;
  pause: () => void;
}

// One workflow owns the target until it is dismissed or its close is confirmed.
// Discard is permission to unmount once released, never an eager reset of the live editor.
export function createProjectCloseFlow(env: Environment) {
  let phase: ProjectClosePhase | undefined;
  let running = false;
  let approved: CloseDraft[] = [];
  let allowHistory = false;
  let saveApproved = false;
  let released = false;
  const savedAreas = new Set<string>();
  const show = (next: ProjectClosePhase, items = approved) => {
    phase = next;
    env.show(
      next,
      items.map((d) => d.area),
      [...savedAreas],
    );
  };
  const refresh = async () => {
    show('closing');
    if (await env.refresh()) env.home();
    else show('refreshFailed');
  };
  const finish = async () => {
    if (!released) {
      released = true;
      env.closed();
    }
    await refresh();
  };
  const ask = (items: CloseDraft[]) => {
    approved = items.map((d) => ({ ...d }));
    saveApproved = false;
    show(
      items.some((d) => d.unknown)
        ? 'saveUnknown'
        : items.some((d) => d.conflict)
          ? 'conflict'
          : 'drafts',
    );
  };
  const matches = (items: CloseDraft[]) =>
    items.length === approved.length &&
    items.every(
      (d, i) =>
        d.version === approved[i]?.version &&
        d.unknown === approved[i]?.unknown &&
        d.conflict === approved[i]?.conflict,
    );
  const run = async (action?: ProjectCloseAction): Promise<void> => {
    if (action === 'home') return env.home();
    if (action === 'refresh') return refresh();
    if (action === 'cancel' || action === 'edit' || action === 'review' || action === 'recording')
      return env.dismiss(action !== 'cancel');
    const original = env.read();
    if (!original) return show('changed');
    if (!original.current) {
      if (action) return show('changed');
      if (original.busy) return show('busy');
      return env.removeRow();
    }
    const id = original.session;
    const { host } = env;
    const recovery = action === 'verifyClose' || action === 'retryRelease';
    if (!id || !host.inspectProjectClose || !host.closeProjectSession)
      return show(recovery ? 'closeUnknown' : 'busy');
    if (original.pendingAction && !recovery) return show('pendingAction');
    if (original.busy && !recovery) return show('busy');
    show(recovery ? 'closing' : 'checking');
    const inspect = await host.inspectProjectClose(id);
    const target = env.read();
    if (!target?.current || id !== target.session) return show('changed');
    if (inspect.state === 'closed') return finish();
    if (inspect.state === 'stale') return show('changed');
    if (inspect.state === 'busy' || target.busy) return show(recovery ? 'closeUnknown' : 'busy');
    if (inspect.state === 'partial' && action !== 'retryRelease') return show('releaseFailed');
    if (inspect.state === 'ready' && recovery) return show('closeFailed');
    if (!recovery) {
      if (target.pendingAction) return show('pendingAction');
      if (!action || !matches(target.drafts)) {
        if (target.drafts.length) return ask(target.drafts);
        approved = [];
        if (inspect.hasHistory) return show('history');
      }
      if (action === 'save' || action === 'retrySave' || action === 'verifySave') {
        if (action === 'save' || action === 'retrySave') saveApproved = true;
        const item =
          action === 'verifySave' ? target.drafts.find((d) => d.unknown) : target.drafts[0];
        if (!item) return show('changed');
        const remaining = approved.filter((d) => d.version !== item.version);
        show('saving');
        const result = await item.save();
        if (result === 'saved') savedAreas.add(item.area);
        await env.afterSave(result === 'saved');
        const latest = env.read();
        if (!latest?.current || id !== latest.session) return show('changed');
        approved = latest.drafts.map((d) => ({ ...d }));
        if (!saveApproved && result !== 'saveUnknown') {
          if (approved.length) return ask(approved);
          return run();
        }
        if (result !== 'saved') return show(result);
        if (latest.busy) return show('busy');
        if (approved.length) {
          if (approved.some((d) => !remaining.some((r) => r.version === d.version)))
            return ask(approved);
          if (approved.some((d) => d.unknown || d.conflict)) return ask(approved);
          return run('save');
        }
        allowHistory = true;
        return run('close');
      }
      if (target.drafts.some((d) => d.unknown || d.conflict)) return ask(target.drafts);
      if (action === 'discard' || action === 'close') allowHistory = true;
      if (target.drafts.length && action !== 'discard' && action !== 'retryClose')
        return ask(target.drafts);
      if (inspect.hasHistory && !allowHistory) return show('history');
    }
    env.pause();
    show('closing');
    const result = await host.closeProjectSession(id, allowHistory);
    if (result.state === 'closed') return finish();
    if (result.state === 'partial') return show('releaseFailed');
    if (result.state === 'stale') return show('changed');
    if (result.state === 'busy') return show(recovery ? 'closeUnknown' : 'busy');
    show(recovery ? 'releaseFailed' : 'closeFailed');
  };
  return async (action?: ProjectCloseAction) => {
    if (running) return;
    running = true;
    try {
      await run(action);
    } catch {
      if (released) show('refreshFailed');
      else if (phase === 'checking') show('busy');
      else if (phase === 'saving') show('saveUnknown');
      else show('closeUnknown');
    } finally {
      running = false;
    }
  };
}
